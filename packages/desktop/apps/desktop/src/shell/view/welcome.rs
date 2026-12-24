//! First-launch welcome screen: local/guest mode is the primary path and an UMBA Account is an
//! optional enhancement. Shown instead of Desktop's default-project onboarding until the user
//! chooses; choosing either path persists so returning launches skip it.
//!
//! The local choice opens the normal workspace via the existing onboarding path (default
//! project + new session). The account choice enters the same local workspace first and opens
//! Settings › UMBA Account, where sign-in is optional and never gates local functionality.

use std::sync::OnceLock;
use std::sync::atomic::{AtomicBool, Ordering};

use opencode_ui::wordmark::{GLYPH_RECTS, SLOT_X, TARGET};
use rune::{Align, Color, Cx, Direction, El, TextStyle, Tx, col, el, row, text};
use rune_kit::ButtonVariant;

use crate::App;
use crate::palette::{Pal, kit};

const SETTINGS_NS: &str = "opencode.settings";
const COMPLETE_KEY: &str = "guestWelcomeComplete";

static VISIBLE: AtomicBool = AtomicBool::new(false);
static COMPLETED: AtomicBool = AtomicBool::new(false);
static STORED: OnceLock<bool> = OnceLock::new();

fn stored_complete() -> bool {
    *STORED.get_or_init(|| {
        crate::storage::json(SETTINGS_NS, COMPLETE_KEY)
            .and_then(|v| v.as_bool())
            .unwrap_or(false)
    })
}

/// Whether the user has already chosen guest or account mode on this profile.
pub(crate) fn completed() -> bool {
    COMPLETED.load(Ordering::Acquire) || stored_complete()
}

fn complete() {
    COMPLETED.store(true, Ordering::Release);
    VISIBLE.store(false, Ordering::Release);
    crate::storage::set_json_owned(SETTINGS_NS, COMPLETE_KEY, serde_json::Value::Bool(true));
}

/// Marks the welcome as pending for this profile (the first-launch onboarding path calls this
/// instead of creating the default project immediately).
pub(crate) fn show(s: &mut App, tx: &mut Tx) {
    if completed() {
        return;
    }
    VISIBLE.store(true, Ordering::Release);
    super::splash::reveal_now(s, tx);
}

/// Full-window welcome replaces the shell only for a fresh, local, attended profile.
pub(crate) fn should_show(s: &App) -> bool {
    VISIBLE.load(Ordering::Acquire)
        && !completed()
        && !crate::headless()
        && !s.window.is_settings()
        && crate::storage::is_ready()
        && crate::launch::onboarding::eligible_for_onboarding(s)
        && crate::launch::onboarding::is_pending()
}

/// "Start coding locally": persist the guest choice and continue through normal onboarding.
pub(crate) fn start_local(s: &mut App, tx: &mut Tx) {
    complete();
    crate::launch::onboarding::first_launch(s, tx);
}

/// "Sign in with UMBA Account": enter local mode first so the workspace is never gated, then
/// open Settings › UMBA Account where browser sign-in lives.
pub(crate) fn sign_in(s: &mut App, tx: &mut Tx) {
    start_local(s, tx);
    s.open_settings_at(crate::settings::pages::Page::Plugin("umba-account.umba-account".into()));
}

fn brand_wordmark(p: &Pal) -> El {
    let w = 140.0_f32;
    let k = w / 234.0;
    let h = 42.0 * k;
    let stem: Color = p.text.alpha(if p.dark { 0.28 } else { 0.22 });
    let mut logo = el()
        .key("welcome-brand")
        .role("img")
        .label("UMBA CODE")
        .size(w, h)
        .dir(Direction::Ltr);
    for (i, &gi) in TARGET.iter().enumerate() {
        let xoff = SLOT_X[i];
        for (x, y, rw, rh, _counter) in GLYPH_RECTS[usize::from(gi)] {
            logo = logo.child(el().absolute((xoff + x) * k, y * k).size(rw * k, rh * k).fill(stem));
        }
    }
    row().w_full().justify_center().child(logo)
}

#[allow(deprecated)]
pub(crate) fn view(s: &App, p: &Pal, _cx: &Cx<App>) -> El {
    let _ = s;
    let kit = &kit(p);
    let start = crate::widgets::button("Start coding locally", ButtonVariant::Contrast)
        .size(rune_kit::ButtonSize::Large)
        .on_press(|s: &mut App, tx: &mut Tx| start_local(s, tx))
        .build(kit)
        .w_full()
        .min_h(44.0)
        .key("welcome-start-local");
    let account = crate::widgets::button("Sign in with UMBA Account", ButtonVariant::Neutral)
        .size(rune_kit::ButtonSize::Large)
        .on_press(|s: &mut App, tx: &mut Tx| sign_in(s, tx))
        .build(kit)
        .w_full()
        .min_h(44.0)
        .key("welcome-sign-in");

    let muted = TextStyle::new(13.0, 440.0).lh(20.0);
    let small = TextStyle::new(12.0, 440.0).lh(18.0);

    let card = col()
        .key("welcome-card")
        .w_full()
        .max_w(480.0)
        .gap(18.0)
        .padding(28.0)
        .radius(12.0)
        .fill(p.layer2)
        .box_shadow(Pal::ring_out(p.ring))
        .child(brand_wordmark(p))
        .child(
            col()
                .w_full()
                .gap(8.0)
                .child(
                    text("Welcome to UMBA CODE")
                        .font(TextStyle::new(20.0, 530.0).lh(28.0))
                        .color(p.text)
                        .align(Align::Center),
                )
                .child(
                    text("Start coding locally with your own AI provider credentials. No UMBA Account required.")
                        .font(muted)
                        .color(p.muted)
                        .align(Align::Center)
                        .wrap(),
                ),
        )
        .child(col().w_full().gap(10.0).child(start).child(account))
        .child(
            text("Continue without an account now, then add OpenCode Go, Anthropic, OpenAI, Gemini, OpenRouter, or any supported provider in Settings → Providers.")
                .font(small)
                .color(p.faint)
                .align(Align::Center)
                .wrap(),
        )
        .child(
            text("UMBA Account is optional. Server pairing and remote connections stay available in Settings → Servers.")
                .font(small)
                .color(p.faint)
                .align(Align::Center)
                .wrap(),
        );

    col()
        .key("welcome")
        .role("main")
        .label("Welcome to UMBA CODE")
        .w_full()
        .h_full()
        .fill(p.bg_base)
        .items_center()
        .justify_center()
        .px(24.0)
        .py(32.0)
        .child(card)
}
