//! UMBA CODE `rune_update` configuration: a compile-time UMBA-owned signed release feed
//! (Anomaly Release v1 or Unified API schema), strict Ed25519 + monotonic-sequence trust,
//! loopback-only unsigned debug feeds, and host hooks.
//!
//! Production builds have **no default update feed**. Auto-updates stay disabled unless
//! `UMBA_UPDATE_FEED_URL`, `UMBA_UPDATE_ED25519_PUBLIC_KEYS`, and the platform signing identity
//! (`UMBA_UPDATE_MAC_TEAM_ID` on macOS, `UMBA_UPDATE_WINDOWS_PUBLISHERS` on Windows) are all
//! supplied at compile time. Upstream OpenCode/Anomaly update endpoints and signing identities
//! are never trusted.

use std::sync::Arc;
use std::time::Duration;

use rune_update::config::{
    DEFAULT_CHECK_INTERVAL, DEFAULT_INITIAL_DELAY, DEFAULT_MANIFEST_TIMEOUT,
    UpdaterConfig as RuneUpdaterConfig,
};
use rune_update::feed::{AnomalyFeed, AnomalyProtocol, Feed, allowed_update_url, is_loopback_http};
use rune_update::hooks::{ExternalOpen, ProfileLease, UpdateHooks};
use rune_update::model::BuildChannel;
use rune_update::trust::{MacTeamPolicy, SignatureMode, TrustPolicy, WindowsPublisherPolicy};

#[cfg(target_os = "linux")]
use crate::config_os::{linux_package_name, linux_wm_class};

/// Channel bundle IDs eligible for macOS team updates (`packages/desktop/src/main/identity.ts`).
pub const TEAM_BUNDLE_ID: &str = match option_env!("OPENCODE_RUNE_BUILD_CHANNEL") {
    Some(ch) if matches!(ch.as_bytes(), b"stable") => "ai.opencode.desktop",
    Some(ch) if matches!(ch.as_bytes(), b"beta") => "anomaly.opencode-rune.beta",
    _ => "ai.opencode.desktop.dev",
};

/// Compile-time UMBA-owned release feed configuration. Missing values disable production
/// auto-updates; there is deliberately no upstream or runtime-URL fallback.
const UMBA_UPDATE_FEED_URL: Option<&str> = option_env!("UMBA_UPDATE_FEED_URL");
/// Comma-separated 64-character hex Ed25519 public keys (32 bytes each). Every target and
/// delta patch must carry a signature from one of these keys in production builds.
const UMBA_UPDATE_ED25519_PUBLIC_KEYS: Option<&str> = option_env!("UMBA_UPDATE_ED25519_PUBLIC_KEYS");
/// Apple Developer Team ID required for macOS update bundles in production builds.
#[cfg(target_os = "macos")]
const UMBA_UPDATE_MAC_TEAM_ID: Option<&str> = option_env!("UMBA_UPDATE_MAC_TEAM_ID");
/// Pipe-separated Authenticode publisher CNs required for Windows update artifacts.
#[cfg(windows)]
const UMBA_UPDATE_WINDOWS_PUBLISHERS: Option<&str> = option_env!("UMBA_UPDATE_WINDOWS_PUBLISHERS");

pub(crate) const LEGACY_ENV_PREFIX: &str = "OPENCODE_UPDATE";
const HELPER_PREFIX: &str = "opencode-update-helper-";

pub(crate) const GUI_EXE_NAMES: &[&str] = &[
    "OpenCode",
    "OpenCode Dev",
    "opencode-desktop",
    "opencode-dev",
    "opencode-dev-local",
    "opencode-rune",
];

pub(crate) const EXCLUDED_SIBLING_BINARIES: &[&str] = &[
    "opencode-cli",
    "opencode-pty",
    "opencode-browser-engine",
    "opencode-office-engine",
];

#[cfg(any(target_os = "macos", target_os = "linux"))]
pub(crate) const PREWARM_DATA_FILES: &[&str] = &[
    "opencode.sqlite",
    "opencode.sqlite-wal",
    "opencode.sqlite-shm",
    "opencode.sqlite-boot",
    "opencode.sqlite-handoff",
];

/// A trimmed non-empty environment variable value.
#[allow(clippy::disallowed_methods)]
pub(crate) fn env(name: &str) -> Option<String> {
    std::env::var(name)
        .ok()
        .map(|v| v.trim().to_owned())
        .filter(|v| !v.is_empty())
}

fn trimmed_compile_time(raw: Option<&'static str>) -> Option<&'static str> {
    raw.map(str::trim).filter(|value| !value.is_empty())
}

fn hex_digit(byte: u8) -> Option<u8> {
    match byte {
        b'0'..=b'9' => Some(byte - b'0'),
        b'a'..=b'f' => Some(byte - b'a' + 10),
        b'A'..=b'F' => Some(byte - b'A' + 10),
        _ => None,
    }
}

fn parse_ed25519_key(raw: &str) -> Option<[u8; 32]> {
    if raw.len() != 64 {
        return None;
    }
    let mut key = [0u8; 32];
    for (index, pair) in raw.as_bytes().chunks_exact(2).enumerate() {
        key[index] = (hex_digit(pair[0])? << 4) | hex_digit(pair[1])?;
    }
    Some(key)
}

/// Parses all compile-time Ed25519 keys or returns `None` when absent/malformed (fail closed).
fn compiled_ed25519_keys() -> Option<Vec<[u8; 32]>> {
    let raw = trimmed_compile_time(UMBA_UPDATE_ED25519_PUBLIC_KEYS)?;
    let mut keys = Vec::new();
    for segment in raw.split(',') {
        let trimmed = segment.trim();
        if trimmed.is_empty() {
            continue;
        }
        keys.push(parse_ed25519_key(trimmed)?);
    }
    (!keys.is_empty()).then_some(keys)
}

fn service_host(service_base: &str) -> Option<&str> {
    let (_, rest) = service_base.split_once("://")?;
    let without_qf = rest.split(['?', '#']).next().unwrap_or_default();
    let authority = without_qf.split('/').next().unwrap_or_default();
    let host_port = authority
        .rsplit_once('@')
        .map_or(authority, |(_, host)| host);
    if let Some(after) = host_port.strip_prefix('[') {
        after.split_once(']').map(|(host, _)| host)
    } else {
        Some(host_port.split(':').next().unwrap_or_default())
    }
}

fn host_matches_suffix(host: &str, suffix: &str) -> bool {
    let host = host.trim_end_matches('.').to_ascii_lowercase();
    host == suffix || (host.len() > suffix.len() && host.ends_with(&format!(".{suffix}")))
}

/// True for upstream OpenCode/Anomaly update hosts that UMBA CODE must never contact.
pub(crate) fn is_upstream_update_host(service_base: &str) -> bool {
    service_host(service_base).is_some_and(|host| {
        host_matches_suffix(host, "opencode.ai") || host_matches_suffix(host, "anoma.ly")
    })
}

/// Explicit local development feed override (debug builds only). Unsigned loopback HTTP is
/// permitted for local testing; any non-loopback debug feed requires compiled Ed25519 keys.
pub(crate) fn debug_feed() -> Option<String> {
    if !cfg!(debug_assertions) {
        return None;
    }
    #[cfg(any(target_os = "macos", target_os = "linux"))]
    let raw = env("OPENCODE_RUNE_UPDATE_FEED").or_else(|| env("OPENCODE_RUNE_RELEASE_URL"));
    #[cfg(not(any(target_os = "macos", target_os = "linux")))]
    let raw = env("OPENCODE_RUNE_UPDATE_FEED");
    let url = raw?;
    if !allowed_update_url(&url) || is_upstream_update_host(&url) {
        opencode_kernel::diag_eprintln!("updater: ignoring disallowed debug update feed");
        return None;
    }
    if compiled_ed25519_keys().is_none() && !is_loopback_http(&url) {
        opencode_kernel::diag_eprintln!(
            "updater: ignoring unsigned non-loopback debug update feed"
        );
        return None;
    }
    Some(url.trim_end_matches('/').to_owned())
}

#[cfg(target_os = "macos")]
fn production_mac_team() -> Option<MacTeamPolicy> {
    trimmed_compile_time(UMBA_UPDATE_MAC_TEAM_ID)
        .filter(|team| !team.chars().any(char::is_whitespace))
        .map(|team| MacTeamPolicy::TeamId(team.to_owned()))
}

#[cfg(not(target_os = "macos"))]
fn production_mac_team() -> Option<MacTeamPolicy> {
    Some(MacTeamPolicy::Disabled)
}

#[cfg(windows)]
fn production_windows_publisher() -> Option<WindowsPublisherPolicy> {
    let publishers: Vec<String> = trimmed_compile_time(UMBA_UPDATE_WINDOWS_PUBLISHERS)?
        .split('|')
        .map(str::trim)
        .filter(|publisher| !publisher.is_empty())
        .map(str::to_owned)
        .collect();
    (!publishers.is_empty()).then_some(WindowsPublisherPolicy::AnyOf(publishers))
}

#[cfg(not(windows))]
fn production_windows_publisher() -> Option<WindowsPublisherPolicy> {
    Some(WindowsPublisherPolicy::Disabled)
}

struct ProductionFeed {
    service_url: String,
    ed25519_public_keys: Vec<[u8; 32]>,
    mac_team: MacTeamPolicy,
    windows_publisher: WindowsPublisherPolicy,
}

/// Resolves the compile-time UMBA signed feed. Fails closed unless the URL, Ed25519 keys, and
/// per-OS signing identity are all valid; never falls back to an upstream endpoint.
fn production_feed() -> Option<ProductionFeed> {
    let service_url = trimmed_compile_time(UMBA_UPDATE_FEED_URL)?;
    if !allowed_update_url(service_url) || is_upstream_update_host(service_url) {
        return None;
    }
    let ed25519_public_keys = compiled_ed25519_keys()?;
    Some(ProductionFeed {
        service_url: service_url.trim_end_matches('/').to_owned(),
        ed25519_public_keys,
        mac_team: production_mac_team()?,
        windows_publisher: production_windows_publisher()?,
    })
}

#[cfg(target_os = "macos")]
pub(crate) fn debug_skip_gatekeeper() -> bool {
    cfg!(debug_assertions) && env("OPENCODE_RUNE_SKIP_GATEKEEPER").as_deref() == Some("1")
}

pub(crate) fn harness_opt_in() -> bool {
    let update_feed = env("OPENCODE_RUNE_UPDATE_FEED");
    let release_url = env("OPENCODE_RUNE_RELEASE_URL");
    let allow = env("OPENCODE_RUNE_ALLOW_HARNESS_UPDATES");
    rune_update::policy::opt_in_active(
        cfg!(debug_assertions),
        cfg!(any(target_os = "macos", target_os = "linux")),
        update_feed.as_deref(),
        release_url.as_deref(),
        allow.as_deref(),
    )
}

#[cfg(target_os = "macos")]
const NIX_MACOS_BUNDLE_ID_TAG: &[u8] = b"<string>ai.opencode.desktop.nix</string>";
#[cfg(target_os = "macos")]
const INFO_PLIST_MAX_BYTES: u64 = 16 * 1024;

/// True when `OPENCODE_DISABLE_AUTOUPDATE` is set to `1` or `true` (case-insensitive),
/// matching `packages/cli/src/services/updater.ts`.
pub(crate) fn env_autoupdate_disabled() -> bool {
    env("OPENCODE_DISABLE_AUTOUPDATE").is_some_and(|v| v == "1" || v.eq_ignore_ascii_case("true"))
}

#[cfg(unix)]
fn path_in_nix_store(path: &std::path::Path) -> bool {
    path.to_string_lossy().contains("/nix/store/")
}

#[cfg(target_os = "macos")]
fn has_nix_macos_bundle_id(exe: &std::path::Path) -> bool {
    use std::io::Read as _;

    let Some(plist) = exe
        .parent()
        .and_then(std::path::Path::parent)
        .map(|contents| contents.join("Info.plist"))
    else {
        return false;
    };
    let Ok(file) = std::fs::File::open(plist) else {
        return false;
    };
    let mut buf = Vec::new();
    if file.take(INFO_PLIST_MAX_BYTES).read_to_end(&mut buf).is_err() {
        return false;
    }
    buf.windows(NIX_MACOS_BUNDLE_ID_TAG.len())
        .any(|window| window == NIX_MACOS_BUNDLE_ID_TAG)
}

/// True when the running executable belongs to a Nix install: under `/nix/store/` directly or
/// after resolving symlinks, or on macOS inside a copied `.app` bundle with the Nix bundle ID.
pub(crate) fn is_nix_install() -> bool {
    #[cfg(unix)]
    {
        let Ok(exe) = std::env::current_exe() else {
            return false;
        };
        if path_in_nix_store(&exe) {
            return true;
        }
        let canonical = std::fs::canonicalize(&exe).ok();
        if canonical.as_deref().is_some_and(path_in_nix_store) {
            return true;
        }
        #[cfg(target_os = "macos")]
        if has_nix_macos_bundle_id(&exe)
            || canonical
                .as_deref()
                .is_some_and(|path| path != exe.as_path() && has_nix_macos_bundle_id(path))
        {
            return true;
        }
        false
    }
    #[cfg(not(unix))]
    {
        false
    }
}

/// Active signed feed URL, if any. Debug builds may override with an explicit local test feed;
/// production builds only use the compiled, signed UMBA feed and otherwise stay disabled.
pub(crate) fn active_service_url() -> Option<String> {
    debug_feed().or_else(|| production_feed().map(|feed| feed.service_url))
}

/// True when this build has a validated update feed configured. Missing feed disables the updater.
pub(crate) fn updater_configured() -> bool {
    active_service_url().is_some()
}

fn is_unified_service(service_base: &str) -> bool {
    let Some((_, rest)) = service_base.split_once("://") else {
        return false;
    };
    let without_qf = rest.split(['?', '#']).next().unwrap_or_default();
    let path = match without_qf.find('/') {
        Some(idx) => &without_qf[idx..],
        None => "",
    };
    let trimmed_path = path.trim_end_matches('/');
    trimmed_path.ends_with("/update") || trimmed_path.ends_with("/api")
}

fn effective_build_channel() -> &'static str {
    let ch = crate::build_channel();
    if ch == "local" {
        option_env!("OPENCODE_RUNE_BUILD_CHANNEL")
            .filter(|s| !s.is_empty())
            .unwrap_or(ch)
    } else {
        ch
    }
}

pub(crate) fn feed_channel_for(service_base: &str, build_channel: &str) -> String {
    match (is_unified_service(service_base), build_channel) {
        (_, "stable") => "stable".to_owned(),
        (true, "beta") => "beta".to_owned(),
        _ => "dev".to_owned(),
    }
}

fn wire_channel_for<'a>(service_base: &str, feed_channel: &'a str) -> &'a str {
    if is_unified_service(service_base) && feed_channel == "stable" {
        "latest"
    } else {
        feed_channel
    }
}

fn initial_delay() -> Duration {
    env("OPENCODE_RUNE_UPDATE_INITIAL_DELAY_MS")
        .and_then(|v| v.parse::<u64>().ok())
        .map_or(DEFAULT_INITIAL_DELAY, Duration::from_millis)
}

fn manifest_timeout() -> Duration {
    #[cfg(debug_assertions)]
    if crate::build_channel() == "local"
        && let Some(ms) =
            env("OPENCODE_RUNE_MANIFEST_TIMEOUT_MS").and_then(|s| s.parse::<u64>().ok())
    {
        return Duration::from_millis(ms.max(50));
    }
    DEFAULT_MANIFEST_TIMEOUT
}

fn bundle_id_for_os() -> String {
    #[cfg(target_os = "macos")]
    {
        TEAM_BUNDLE_ID.to_owned()
    }
    #[cfg(target_os = "linux")]
    {
        linux_wm_class().to_owned()
    }
    #[cfg(windows)]
    {
        crate::windows_product()
            .map(|p| p.id().to_owned())
            .unwrap_or_else(|| TEAM_BUNDLE_ID.to_owned())
    }
    #[cfg(not(any(target_os = "macos", target_os = "linux", windows)))]
    {
        TEAM_BUNDLE_ID.to_owned()
    }
}

/// Builds OpenCode's `rune_update::config::UpdaterConfig`.
pub(crate) fn build_updater_config() -> RuneUpdaterConfig {
    let debug_override = debug_feed();
    let production = if debug_override.is_none() {
        production_feed()
    } else {
        None
    };
    let service = debug_override
        .clone()
        .or_else(|| production.as_ref().map(|feed| feed.service_url.clone()))
        .unwrap_or_default();
    let configured = !service.is_empty();
    let build_ch = BuildChannel::parse(crate::build_channel());
    let feed_ch = feed_channel_for(&service, effective_build_channel());
    let version = crate::build_version();
    let user_agent = format!(
        "umba-code/{}/{version}/desktop",
        wire_channel_for(&service, &feed_ch)
    );

    let mut cfg = RuneUpdaterConfig::new(crate::build_info().product_name, version)
        .with_channels(build_ch, feed_ch)
        .with_legacy_env_prefix(LEGACY_ENV_PREFIX)
        .with_helper_prefix(HELPER_PREFIX)
        .with_user_agent(user_agent)
        .with_manifest_timeout(manifest_timeout());

    cfg.app_slug = "opencode-rune".to_owned();
    cfg.bundle_id = bundle_id_for_os();
    cfg.initial_delay = initial_delay();
    cfg.check_interval = DEFAULT_CHECK_INTERVAL;
    cfg.auto_check = configured && crate::auto_check_enabled();
    cfg.auto_install_on_ready = configured
        && env("OPENCODE_RUNE_AUTO_INSTALL_ON_READY").as_deref() == Some("1");
    cfg.install_on_quit = configured && crate::install_on_quit_enabled();
    cfg.updates_dir = crate::updates_dir();
    cfg.gui_exe_names = GUI_EXE_NAMES.iter().map(|s| (*s).to_owned()).collect();
    cfg.excluded_sibling_binaries = EXCLUDED_SIBLING_BINARIES
        .iter()
        .map(|s| (*s).to_owned())
        .collect();

    #[cfg(windows)]
    {
        cfg = cfg.with_companion_dll(win_install::DLL);
    }
    #[cfg(target_os = "macos")]
    {
        cfg.extra_warm_binaries = vec!["Contents/Resources/opencode-cli".to_owned()];
    }
    #[cfg(target_os = "linux")]
    {
        cfg.extra_warm_binaries = vec![format!("share/{}/opencode-cli", linux_package_name())];
    }

    let trust = if let Some(feed) = production {
        // Production/compiled UMBA feed: signatures, anti-downgrade sequence, and OS signing
        // identities are mandatory. `production_feed()` already rejected missing/malformed values.
        TrustPolicy {
            ed25519_public_keys: feed.ed25519_public_keys,
            signature_mode: SignatureMode::Required,
            enforce_monotonic_sequence: true,
            mac_team: feed.mac_team,
            windows_publisher: feed.windows_publisher,
        }
    } else if debug_override.is_some() {
        // Debug-only feed. Loopback HTTP needs no OS signing identity; when compiled keys exist
        // signatures and monotonic sequences are still strictly enforced.
        let keys = compiled_ed25519_keys().unwrap_or_default();
        let signed = !keys.is_empty();
        TrustPolicy {
            ed25519_public_keys: keys,
            signature_mode: if signed {
                SignatureMode::Required
            } else {
                SignatureMode::Disabled
            },
            enforce_monotonic_sequence: signed,
            mac_team: MacTeamPolicy::Disabled,
            windows_publisher: WindowsPublisherPolicy::Disabled,
        }
    } else {
        // No validated feed: auto-updates are disabled and every trust check fails closed.
        TrustPolicy {
            ed25519_public_keys: Vec::new(),
            signature_mode: SignatureMode::Disabled,
            enforce_monotonic_sequence: false,
            mac_team: MacTeamPolicy::Disabled,
            windows_publisher: WindowsPublisherPolicy::Disabled,
        }
    };
    cfg.trust = trust;
    cfg
}

pub(crate) fn build_feed(service: &str, feed_channel: &str) -> Arc<dyn Feed> {
    let unified = is_unified_service(service);
    let artifact = if unified { "desktop" } else { "desktop-rune" };
    let protocol = if unified {
        AnomalyProtocol::UnifiedApi
    } else {
        AnomalyProtocol::Auto
    };
    Arc::new(AnomalyFeed::new(service, "opencode", artifact, feed_channel).with_protocol(protocol))
}

/// Parses a raw `rune-update` apply-failure string (`"Could not install <ver>: <why>"` on
/// macOS/Linux or `"Failed to install update <ver>: <why>"` on Windows) and formats it once
/// through OpenCode's localized `rune.updater.applyFailed` template.
pub(crate) fn format_raw_apply_error(err: &str) -> Option<String> {
    let rest = err
        .strip_prefix("Could not install ")
        .or_else(|| err.strip_prefix("Failed to install update "))?;
    let (version, why) = rest.split_once(": ")?;
    Some(
        opencode_i18n::t!(
            "rune.updater.applyFailed",
            version = version,
            why = crate::default_plain_error(why)
        )
        .to_string(),
    )
}

/// Formats an apply-failure or updater error string once, preserving already-localized text.
pub(crate) fn format_apply_error(err: &str) -> String {
    format_raw_apply_error(err).unwrap_or_else(|| crate::plain_error(err))
}

/// Host hooks wiring profile lease, URL policy, `harness_log`, and user-facing error formatting.
#[derive(Clone, Copy, Debug, Default)]
pub(crate) struct OpenCodeUpdateHooks;

impl UpdateHooks for OpenCodeUpdateHooks {
    fn holds_profile(&self) -> ProfileLease {
        match opencode_storage::holds_profile() {
            Some(true) => ProfileLease::Held,
            Some(false) => ProfileLease::NotHeld,
            None => ProfileLease::Unknown,
        }
    }

    fn preflight_external_url(&self, url: &str) -> Result<(), String> {
        if !browser_policy::is_safe_os_external_url(url) || !allowed_update_url(url) {
            return Err(format!("refusing unsafe external download URL: {url}"));
        }
        Ok(())
    }

    fn open_external_url(&self, url: &str) -> Result<ExternalOpen, String> {
        if harness_log::record("openExternal", &[("url", url)]) {
            Ok(ExternalOpen::Handled)
        } else {
            Ok(ExternalOpen::UseSystemDefault)
        }
    }

    fn format_error(&self, err: &str) -> String {
        format_apply_error(err)
    }
}
