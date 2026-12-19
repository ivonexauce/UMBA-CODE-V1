import { describe, expect, test } from "bun:test"
import path from "node:path"

const ROOT = path.resolve(import.meta.dir, "../..")
const read = (relative: string) => Bun.file(path.join(ROOT, relative)).text()
async function readJson<T>(relative: string): Promise<T> {
  return JSON.parse(await read(relative)) as T
}
const readBytes = async (relative: string) => new Uint8Array(await Bun.file(path.join(ROOT, relative)).arrayBuffer())

function pngInfo(bytes: Uint8Array) {
  const signature = [137, 80, 78, 71, 13, 10, 26, 10]
  expect(Array.from(bytes.slice(0, 8))).toEqual(signature)
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  expect(String.fromCharCode(...bytes.slice(12, 16))).toBe("IHDR")
  return { width: view.getUint32(16), height: view.getUint32(20), colorType: bytes[25] }
}

async function expectPng(relative: string, width: number, height: number, colorTypes: number[] = [2, 6]) {
  const info = pngInfo(await readBytes(relative))
  expect({ file: relative, width: info.width, height: info.height }).toEqual({ file: relative, width, height })
  expect(colorTypes).toContain(info.colorType)
}

async function expectIco(relative: string, minImages = 7) {
  const bytes = await readBytes(relative)
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  expect(Array.from(bytes.slice(0, 4))).toEqual([0, 0, 1, 0])
  expect(view.getUint16(4, true)).toBeGreaterThanOrEqual(minImages)
}

async function expectIcns(relative: string) {
  const bytes = await readBytes(relative)
  expect(String.fromCharCode(...bytes.slice(0, 4))).toBe("icns")
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  expect(view.getUint32(4, false)).toBe(bytes.byteLength)
}

describe("UMBA CODE brand assets", () => {
  test("SVG marks carry the navy, cream and gold palette without old upstream fills", async () => {
    const expected: Record<string, string[]> = {
      "packages/identity/mark.svg": ["#14243A", "#F7F5F0", "#B49A63"],
      "packages/identity/mark-light.svg": ["#F7F5F0", "#14243A", "#7D6938"],
      "packages/ui/src/assets/favicon/favicon.svg": ["#14243A", "#F7F5F0", "#B49A63"],
      "packages/ui/src/assets/favicon/favicon-v3.svg": ["#14243A", "#F7F5F0", "#B49A63"],
      "umba/gateway/console/assets/favicon.svg": ["#14243A", "#F7F5F0", "#B49A63"],
      "umba/gateway/console/assets/mark.svg": ["#14243A", "#F7F5F0", "#B49A63"],
    }
    for (const [file, fills] of Object.entries(expected)) {
      const svg = await read(file)
      expect(svg).toContain("<title>UMBA CODE</title>")
      expect(svg).toContain('aria-label="UMBA CODE"')
      for (const fill of fills) expect(svg).toContain(`fill="${fill}"`)
      for (const old of ["#131010", "#17181C", "#FDFCFC", "#5A5858", "#0B1322", "#F6F4EF", "#C6A767", "#8C6F35"]) {
        expect(svg.toLowerCase()).not.toContain(old.toLowerCase())
      }
    }
    const consoleLogo = await read("packages/desktop/plugins/browser/icons/console-logo.svg")
    expect(consoleLogo).toContain("#14243A")
    expect(consoleLogo).toContain("#B49A63")
    expect(consoleLogo).toContain("#F7F5F0")
    expect(consoleLogo).not.toContain("#0B1322")
    expect(consoleLogo).not.toContain("#131010")
    expect(consoleLogo).not.toContain("#5A5858")
  })

  test("embedded first-frame favicon uses the UMBA CODE palette", async () => {
    const source = await read("packages/desktop/crates/opencode-kit/src/model/mod.rs")
    const line = source.split("\n").find((entry) => entry.startsWith("const OPENCODE_FAVICON"))
    expect(line).toBeDefined()
    expect(line).toContain('fill=\\"#14243A\\"')
    expect(line).toContain('fill=\\"#B49A63\\"')
    expect(line).toContain('fill=\\"#F7F5F0\\"')
    expect(line).not.toContain('fill=\\"white\\"')
    expect(line).not.toContain("#0B1322")
    expect(line).not.toContain("#131010")
    expect(line).not.toContain("#5A5858")
  })

  test("identity and favicon rasters are valid and readable", async () => {
    for (const [file, size] of [
      ["packages/identity/mark-96x96.png", 96],
      ["packages/identity/mark-192x192.png", 192],
      ["packages/identity/mark-512x512.png", 512],
      ["packages/identity/mark-512x512-light.png", 512],
    ] as const) {
      await expectPng(file, size, size, [2])
    }
    for (const file of [
      "packages/ui/src/assets/favicon/favicon-96x96.png",
      "packages/ui/src/assets/favicon/favicon-96x96-v3.png",
    ]) {
      await expectPng(file, 96, 96, [2])
    }
    for (const file of [
      "packages/ui/src/assets/favicon/apple-touch-icon.png",
      "packages/ui/src/assets/favicon/apple-touch-icon-v3.png",
    ]) {
      await expectPng(file, 180, 180, [2])
    }
    await expectPng("packages/ui/src/assets/favicon/web-app-manifest-192x192.png", 192, 192)
    await expectPng("packages/ui/src/assets/favicon/web-app-manifest-512x512.png", 512, 512)
    for (const file of [
      "packages/ui/src/assets/favicon/favicon.ico",
      "packages/ui/src/assets/favicon/favicon-v3.ico",
    ]) {
      await expectIco(file)
    }
    await expectPng("umba/gateway/console/assets/mark-512.png", 512, 512, [2])
    await expectPng("umba/gateway/console/assets/apple-touch-icon.png", 180, 180, [2])
  })

  test("desktop and PWA iconsets are valid with expected dimensions", async () => {
    for (const prefix of [
      "packages/desktop/apps/desktop/assets/icon-prod",
      "packages/desktop/apps/desktop/assets/icon-dev",
    ]) {
      await expectPng(`${prefix}/32x32.png`, 32, 32, [2])
      await expectPng(`${prefix}/64x64.png`, 64, 64, [2])
      await expectPng(`${prefix}/128x128.png`, 128, 128, [2])
      await expectPng(`${prefix}/128x128@2x.png`, 256, 256, [2])
      await expectPng(`${prefix}/art-512.png`, 512, 512, [2])
      await expectPng(`${prefix}/icon.png`, 512, 512, [2])
      for (const size of [16, 22, 24, 32, 48, 64, 128, 256]) {
        await expectPng(`${prefix}/linux/${size}.png`, size, size, [2])
      }
      await expectIco(`${prefix}/icon.ico`)
      await expectIcns(`${prefix}/icon.icns`)
    }
    await expectPng("packages/desktop/apps/desktop/assets/icon-prod/icon.icon/Assets/icon.png", 1024, 1024, [2, 6])
    await expectPng("packages/desktop/apps/desktop/assets/icon-dev/icon-1024.png", 1024, 1024, [2, 6])
    await expectPng("packages/desktop/apps/desktop/assets/icon/art-512.png", 512, 512, [2, 6])
    await expectPng("packages/desktop/apps/desktop/assets/icon/icon-1024.png", 1024, 1024, [2, 6])
    for (const size of [16, 22, 24, 32, 48, 64, 128, 256]) {
      await expectPng(`packages/desktop/apps/desktop/assets/icon/linux/${size}.png`, size, size, [2, 6])
    }
    await expectIco("packages/desktop/apps/desktop/assets/icon.ico", 10)
    await expectIcns("packages/desktop/apps/desktop/assets/icon.icns")
    await expectIcns("packages/desktop/apps/desktop/assets/stray-icon.icns")

    for (const [file, size] of [
      ["packages/desktop/apps/web/pwa/icons/apple-touch-icon.png", 180],
      ["packages/desktop/apps/web/pwa/icons/favicon-32.png", 32],
      ["packages/desktop/apps/web/pwa/icons/favicon-96.png", 96],
      ["packages/desktop/apps/web/pwa/icons/icon-192.png", 192],
      ["packages/desktop/apps/web/pwa/icons/icon-512.png", 512],
      ["packages/desktop/apps/web/pwa/icons/maskable-192.png", 192],
      ["packages/desktop/apps/web/pwa/icons/maskable-512.png", 512],
    ] as const) {
      await expectPng(file, size, size, [2])
    }
  })

  test("README banners are valid 784x176 PNGs", async () => {
    await expectPng(".github/assets/logo-ornate-dark.png", 784, 176, [2, 6])
    await expectPng(".github/assets/logo-ornate-light.png", 784, 176, [2, 6])
  })
})

describe("UMBA CODE product palette and metadata", () => {
  test("desktop theme and default theme use UMBA CODE navy/gold tokens", async () => {
    const theme = await readJson<{ name: string; palette: Record<string, string> }>(
      "packages/desktop/apps/desktop/assets/theme.json",
    )
    expect(theme.name).toBe("UMBA CODE")
    expect(Object.keys(theme.palette).length).toBeGreaterThanOrEqual(159)
    expect(theme.palette["grey-1200"]).toBe("#0e1b2cff")
    expect(theme.palette["grey-1100"]).toBe("#14243aff")
    expect(theme.palette["gold-400"]).toBe("#c9b17aff")
    expect(theme.palette["gold-500"]).toBe("#b49a63ff")
    expect(theme.palette["gold-600"]).toBe("#99804dff")
    expect(theme.palette["gold-700"]).toBe("#7d673bff")
    expect(theme.palette["blue-400"]).toBe("#7fa7cdff")
    expect(theme.palette["blue-600"]).toBe("#245b8fff")

    const themes = JSON.parse(await read("packages/desktop/apps/desktop/assets/themes.json")) as Array<{
      id: string
      name: string
      light: Record<string, string>
      dark: Record<string, string>
    }>
    const oc2 = themes.find((entry) => entry.id === "oc-2")
    expect(oc2?.name).toBe("UMBA CODE")
    expect(oc2?.light["text-stronger"]).toBe("#14243aff")
    expect(oc2?.light["icon-interactive-base"]).toBe("#245b8fff")
    expect(oc2?.light["icon-warning-base"]).toBe("#8e793fff")
    expect(oc2?.dark["text-stronger"]).toBe("#f7f5f0ff")
    expect(oc2?.dark["background-stronger"]).toBe("#1a2d45ff")
    expect(oc2?.dark["icon-interactive-base"]).toBe("#7fa7cdff")
    expect(oc2?.dark["icon-warning-base"]).toBe("#c9b17aff")
  })

  test("desktop locales carry UMBA CODE names, description, copyright and website", async () => {
    const rune = await readJson<Record<string, string>>("packages/desktop/crates/opencode-i18n/locales/rune/en.json")
    const official = await readJson<Record<string, string>>("packages/desktop/crates/opencode-i18n/locales/official/en.json")
    expect(rune["rune.crash.fatal"]).toBe("UMBA CODE crashed unexpectedly.")
    expect(rune["rune.home.noServer.title"]).toBe("No UMBA CODE server found")
    expect(official["settings.about.description"]).toBe("UMBA CODE, the AI-powered software development environment")
    expect(official["settings.about.copyright"]).toBe("© UMBA Consulting Engineers")
    expect(official["settings.about.website"]).toBe("github.com/anomalyco/opencode")
    expect(official["settings.about.trademark"]).toContain("UMBA CODE is an independent distribution")
    expect(official["plugin.updater.action.download"]).toBe("Download UMBA CODE")
    expect(official["plugin.updater.check.unavailable"]).toContain("UMBA CODE")
    expect((await read("packages/desktop/crates/opencode-i18n/locales/rune/en.json")).match(/UMBA CODE/g)?.length).toBe(50)
    expect((await read("packages/desktop/crates/opencode-i18n/locales/official/en.json")).match(/UMBA CODE/g)?.length).toBe(83)
  })

  test("desktop web loading shell, PWA manifest and UI favicon manifest are branded", async () => {
    const index = await read("packages/desktop/apps/web/index.html")
    expect(index).toContain("<title>UMBA CODE</title>")
    expect(index).toContain('name="apple-mobile-web-app-title" content="UMBA CODE"')
    expect(index).toContain('content="#f7f5f0"')
    expect(index).toContain('content="#14243a"')
    expect(index).toContain("--bg-deep: #f7f5f0")
    expect(index).toContain("--bg-deep: #14243a")
    expect(index).not.toContain("#fafafa")
    expect(index).not.toContain("#080808")

    const boot = await read("packages/desktop/apps/web/boot.js")
    expect(boot).toContain("const THEME_COLORS = { light: '#f7f5f0', dark: '#14243a' };")
    expect(boot).not.toContain("light: '#fafafa'")

    const webManifest = await readJson<{
      name: string
      short_name: string
      background_color: string
      theme_color: string
      user_preferences: { color_scheme_dark: { background_color: string; theme_color: string } }
      icons: Array<{ src: string }>
    }>("packages/desktop/apps/web/pwa/manifest.webmanifest")
    expect(webManifest.name).toBe("UMBA CODE")
    expect(webManifest.short_name).toBe("UMBA")
    expect(webManifest.background_color).toBe("#f7f5f0")
    expect(webManifest.theme_color).toBe("#f7f5f0")
    expect(webManifest.user_preferences.color_scheme_dark.background_color).toBe("#14243a")
    expect(webManifest.user_preferences.color_scheme_dark.theme_color).toBe("#14243a")
    expect(webManifest.icons.map((icon) => icon.src)).toEqual([
      "icons/icon-192.png",
      "icons/icon-512.png",
      "icons/maskable-192.png",
      "icons/maskable-512.png",
      "icons/apple-touch-icon.png",
    ])

    const siteManifest = await readJson<{
      name: string
      short_name: string
      theme_color: string
      background_color: string
    }>("packages/ui/src/assets/favicon/site.webmanifest")
    expect(siteManifest.name).toBe("UMBA CODE")
    expect(siteManifest.short_name).toBe("UMBA")
    expect(siteManifest.theme_color).toBe("#14243a")
    expect(siteManifest.background_color).toBe("#14243a")
  })

  test("gateway console and desktop-auth pages share the navy/gold palette", async () => {
    const css = await read("umba/gateway/console/styles.css")
    expect(css).toContain("--bg: #14243a;")
    expect(css).toContain("--bg-raised: #1a2d45;")
    expect(css).toContain("--text: #f7f5f0;")
    expect(css).toContain("--accent: #b49a63;")
    expect(css).toContain("--blue: #245b8f;")
    expect(css).not.toContain("#131010")
    expect(css).not.toContain("#0b1322")
    expect(css).not.toContain("#2b2525")

    const authCss = await read("umba/gateway/console/desktop-auth.css")
    expect(authCss).toContain("--bg: #0f1c2e;")
    expect(authCss).toContain("--bg-navy: #14243a;")
    expect(authCss).toContain("--gold: #b49a63;")
    expect(authCss).toContain("--text: #f7f5f0;")
    expect(authCss).toContain("--blue: #245b8f;")

    const html = await read("umba/gateway/console/index.html")
    expect(html).toContain("<title>UMBA CODE Console</title>")
    expect(html).toContain('name="theme-color" content="#14243a"')

    const manifest = await readJson<{
      name: string
      short_name: string
      theme_color: string
      background_color: string
    }>("umba/gateway/console/assets/manifest.webmanifest")
    expect(manifest.name).toBe("UMBA CODE Console")
    expect(manifest.short_name).toBe("UMBA CODE")
    expect(manifest.theme_color).toBe("#14243a")
    expect(manifest.background_color).toBe("#14243a")
  })

  test("build, packaging and installer scripts show UMBA CODE while preserving upstream identifiers", async () => {
    const buildApp = await read("packages/desktop/apps/desktop/scripts/build-app.sh")
    expect(buildApp).toContain('PRODUCT_NAME="UMBA CODE"')
    expect(buildApp).toContain('PRODUCT_NAME="UMBA CODE Dev"')
    expect(buildApp).toContain('PRODUCT_NAME="UMBA CODE (Rune) Beta"')
    expect(buildApp).toContain("Copyright © $(date +%Y) UMBA Consulting Engineers")
    expect(buildApp).not.toContain("Copyright © $(date +%Y) OpenCode")
    expect(buildApp).toContain("DEFAULT_EXE_NAME=OpenCode")
    expect(buildApp).toContain('DEFAULT_BUNDLE_ID=ai.opencode.desktop')
    expect(buildApp).toContain("DEFAULT_URL_SCHEME=opencode")

    const validate = await read("packages/desktop/apps/desktop/scripts/validate-app.sh")
    expect(validate).toContain('default_name="UMBA CODE"')
    expect(validate).toContain('default_name="UMBA CODE Dev"')
    expect(validate).toContain('default_name="UMBA CODE (Rune) Beta"')
    expect(validate).toContain("default_exe=OpenCode")

    const linux = await read("packages/desktop/apps/desktop/scripts/package-linux.sh")
    expect(linux).toContain('app_name=${OPENCODE_RUNE_APP_NAME:-"UMBA CODE"}')
    expect(linux).toContain('app_name=${OPENCODE_RUNE_APP_NAME:-"UMBA CODE Dev"}')
    expect(linux).toContain('app_name=${OPENCODE_RUNE_APP_NAME:-"UMBA CODE (Rune) Beta"}')
    expect(linux).toContain('stem="$out/UMBA-CODE-Rune-$version-linux-$arch"')
    expect(linux).toContain("slug=opencode")
    expect(linux).toContain("wm_class=${OPENCODE_RUNE_BUNDLE_ID:-ai.opencode.desktop}")

    const powershell = await read("packages/desktop/apps/installer/scripts/package.ps1")
    expect(powershell).toContain('$stem = "UMBA-CODE-Rune-$version-windows-$Arch"')
    expect(powershell).toContain('default "UMBA CODE" on stable, "UMBA CODE Dev" on dev/other')
    expect(powershell).toContain('default "ai.opencode.desktop" on stable')

    const winProduct = await read("packages/desktop/crates/win-install/src/product.rs")
    expect(winProduct).toContain('pub const PUBLISHER: &str = "UMBA Consulting Engineers";')
    expect(winProduct).toContain('pub const HOMEPAGE: &str = "https://github.com/ivonexauce/UMBA-CODE-V1";')
    expect(winProduct).toContain('Some("stable") => "UMBA CODE"')
    expect(winProduct).toContain('Some(_) => "UMBA CODE (Rune) Beta"')
    expect(winProduct).toContain('None => "UMBA CODE Dev"')
    expect(winProduct).toContain('"OpenCode.exe".to_owned()')
    expect(winProduct).toContain("anomaly.opencode-rune.beta")

    const thin = await read("packages/desktop/apps/desktop-thin/src/main.rs")
    expect(thin).toContain('wide("UMBA CODE".as_ref())')

    const setupManifest = await read("packages/desktop/apps/installer/setup.manifest")
    expect(setupManifest).toContain('name="UMBAConsultingEngineers.UmbacodeSetup"')
    expect(setupManifest).not.toContain("Anomaly.OpenCodeRune")
    const appManifest = await read("packages/desktop/apps/desktop/assets/windows/app.manifest")
    expect(appManifest).toContain('name="UMBAConsultingEngineers.Umbacode"')
    expect(appManifest).not.toContain("Anomaly.OpenCodeRune")
  })

  test("desktop user-visible strings and links are rebranded and updater is fail-closed", async () => {
    const rustFiles: Array<[string, string]> = [
      ["packages/desktop/apps/desktop/src/shell/menus/app_menu.rs", "UMBA CODE"],
      ["packages/desktop/apps/desktop/src/shell/menus/menubar.rs", "UMBA-CODE-V1"],
      ["packages/desktop/apps/desktop/src/shell/view/settings_window.rs", "UMBA CODE"],
      ["packages/desktop/apps/desktop/src/shell/perf/panel.rs", "UMBA CODE"],
      ["packages/desktop/apps/desktop/src/workspace/lifecycle/launch/boot.rs", "UMBA CODE"],
      ["packages/desktop/apps/desktop/src/workspace/lifecycle/keep_awake.rs", "UMBA CODE"],
      ["packages/desktop/apps/desktop/src/workspace/servers/sidecar/cli.rs", "UMBA CODE"],
      ["packages/desktop/apps/desktop/src/workspace/servers/sidecar/version_notice.rs", "UMBA CODE"],
      ["packages/desktop/apps/desktop/src/workspace/servers/connect_screen/view.rs", "UMBA CODE"],
      ["packages/desktop/apps/desktop/src/workspace/system/install.rs", "UMBA CODE"],
      ["packages/desktop/apps/desktop/src/plugin_host/aux_windows/host.rs", "UMBA CODE"],
      ["packages/desktop/apps/desktop/src/plugin_host/native/app_control.rs", "UMBA CODE"],
      ["packages/desktop/apps/desktop/src/dialogs/settings/updater_fallback.rs", "UMBA CODE"],
      ["packages/desktop/apps/desktop/src/surfaces/updater.rs", "UMBA CODE"],
      ["packages/desktop/apps/desktop/src/surfaces/updater_progress.rs", "UMBA CODE"],
      ["packages/desktop/apps/desktop/src/session/pages/mod.rs", "UMBA CODE"],
      ["packages/desktop/features/updater/src/lib.rs", "UMBA CODE"],
      ["packages/desktop/features/settings/src/pages/about.rs", "anomalyco/opencode"],
      ["packages/desktop/features/settings/src/pages/general.rs", "UMBA-CODE-V1"],
      ["packages/desktop/features/settings/src/pages/console_link.rs", "UMBA-CODE-V1"],
      ["packages/desktop/features/settings/src/pages/appearance.rs", "UMBA-CODE-V1"],
      ["packages/desktop/features/narrow/src/tabs.rs", "UMBA-CODE-V1"],
      ["packages/desktop/apps/desktop/src/shell/commands/mod.rs", "UMBA-CODE-V1"],
      ["packages/desktop/apps/desktop/src/shell/view/home/projects.rs", "UMBA-CODE-V1"],
      ["packages/desktop/features/workspace-tools/src/rune_mcp/mod.rs", "UMBA CODE"],
    ]
    for (const [file, needle] of rustFiles) {
      expect(await read(file)).toContain(needle)
    }
    const appMenu = await read("packages/desktop/apps/desktop/src/shell/menus/app_menu.rs")
    expect(appMenu).toContain("https://github.com/ivonexauce/UMBA-CODE-V1/issues/new?template=feature-request.yml")
    expect(appMenu).toContain("https://github.com/ivonexauce/UMBA-CODE-V1/issues/new?template=bug-report.yml")
    expect(appMenu).not.toContain("anomalyco/opencode")
    const about = await read("packages/desktop/features/settings/src/pages/about.rs")
    expect(about).toContain("https://github.com/anomalyco/opencode")

    const updaterConfig = await read("packages/desktop/features/updater/src/config.rs")
    expect(updaterConfig).not.toContain("DEFAULT_SERVICE_URL")
    expect(updaterConfig).toContain('option_env!("UMBA_UPDATE_FEED_URL")')
    expect(updaterConfig).toContain('option_env!("UMBA_UPDATE_ED25519_PUBLIC_KEYS")')
    expect(updaterConfig).toContain('option_env!("UMBA_UPDATE_MAC_TEAM_ID")')
    expect(updaterConfig).toContain('option_env!("UMBA_UPDATE_WINDOWS_PUBLISHERS")')
    expect(updaterConfig).toContain("signature_mode: SignatureMode::Required")
    expect(updaterConfig).toContain("enforce_monotonic_sequence: true")
    expect(updaterConfig).toContain("is_upstream_update_host")
    expect(updaterConfig).toContain("Missing values disable production")
    const brandingDoc = await read("docs/BRANDING_CHANGES.md")
    expect(brandingDoc).toContain("UMBA_UPDATE_FEED_URL")
    expect(brandingDoc).toContain("release blocker")
  })

  test("account surfaces use UMBA Account branding without user-facing BackAI account wording", async () => {
    const locale = await readJson<Record<string, string>>("packages/desktop/plugins/umba-account/locales/en.json")
    expect(locale.title).toBe("UMBA Account")
    expect(locale.description).toBe("Sign in to UMBA CODE with your UMBA Account through your system browser.")
    expect(locale["signedOut.description"]).toBe(
      "Sign in with your UMBA Account to connect UMBA CODE on this device. Sign-in opens in your system browser.",
    )
    expect(locale["signedIn.description"]).toBe("Connected through your UMBA Account (tenant {{tenant}}).")
    expect(locale["action.signIn"]).toBe("Sign in")
    expect(Object.values(locale).join("\n")).not.toContain("BackAI")

    const manifest = await read("packages/desktop/plugins/umba-account/plugin.toml")
    expect(manifest).toContain('name = "UMBA Account"')
    expect(manifest).toContain("UMBA Account through the system browser")
    expect(manifest).not.toMatch(/backai/i)
    expect(await read("packages/desktop/plugins/umba-account/init.js")).not.toMatch(/backai/i)

    const gatewayServer = await read("umba/gateway/src/server.ts")
    expect(gatewayServer).toContain("Sign in or create your UMBA Account in your system browser.")
    expect(gatewayServer).toContain("UMBA Account identity services")
    expect(gatewayServer).toContain("Secured by UMBA Account")
    expect(gatewayServer).not.toContain("BackAI account")
    expect(gatewayServer).not.toContain("BackAI identity")
    expect(gatewayServer).toContain("backaiRuntimeUrl")

    const authJs = await read("umba/gateway/console/desktop-auth.js")
    expect(authJs).toContain("Your UMBA Account was verified.")
    expect(authJs).not.toContain("Your BackAI account")

    const consoleApp = await read("umba/gateway/console/app.js")
    expect(consoleApp).toContain("provided by the connected UMBA Account backend")
    expect(consoleApp).toContain("direct UMBA Account API access")
    expect(consoleApp).not.toContain("BackAI account")
    expect(consoleApp).not.toContain("BackAI models")
    expect(consoleApp).not.toContain("direct BackAI API access")
  })
})
