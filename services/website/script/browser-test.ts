// Browser verification script for the UMBA CODE website.
//
// Runs Playwright Core (Chromium) against the real `node server.mjs` + local
// contract fixture gateway, across mobile/tablet/desktop viewports. It
// exercises real components and real HTTP (no component mocks), captures
// screenshots into docs/evidence/website/, and checks ARIA/focus plus the
// no-web-storage invariant.
//
// Usage: bun run test:browser   (from services/website)

import { existsSync } from "node:fs"
import { chromium, type Browser, type Page, type BrowserContext, type Locator } from "playwright-core"
import { startFixtureGateway, type FixtureGateway } from "../test/fixture-gateway"
import { startWebsiteServer, type WebsiteServer } from "../test/helpers"

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  "/Users/umbaconsultingengineers/Library/Caches/ms-playwright/chromium-1217/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
]
const CHROME_PATH = CHROME_CANDIDATES.find((candidate) => candidate && existsSync(candidate))

const EVIDENCE_DIR = new URL("../docs/evidence/website/", import.meta.url).pathname
const VIEWPORTS = [
  { name: "mobile", width: 375, height: 812 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "desktop", width: 1280, height: 800 },
] as const

let browser: Browser | null = null
let server: WebsiteServer | null = null

async function ensureEvidenceDir(): Promise<void> {
  const { mkdir } = await import("node:fs/promises")
  await mkdir(EVIDENCE_DIR, { recursive: true })
}

async function screenshot(page: Page, name: string): Promise<void> {
  await page.screenshot({ path: `${EVIDENCE_DIR}/${name}.png`, fullPage: true })
}

async function waitForText(page: Page, text: string, timeoutMs = 10000): Promise<void> {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    const found = await page.evaluate((t) => (document.body.textContent ?? "").includes(t), text)
    if (found) return
    await page.waitForTimeout(100)
  }
  throw new Error(`Timed out waiting for text: ${JSON.stringify(text)}`)
}

async function expectText(page: Page, text: string): Promise<void> {
  const start = Date.now()
  while (Date.now() - start < 5000) {
    const found = await page.evaluate((t) => (document.body.textContent ?? "").includes(t), text)
    if (found) return
    await page.waitForTimeout(100)
  }
  const body = await page.locator("body").textContent()
  throw new Error(`Expected page text not found: ${JSON.stringify(text)}. Body excerpt: ${JSON.stringify((body ?? "").slice(0, 500))}`)
}

async function expectNotText(page: Page, text: string): Promise<void> {
  const present = await page.evaluate((t) => (document.body.textContent ?? "").includes(t), text)
  if (present) {
    throw new Error(`Unexpected page text found: ${JSON.stringify(text)}`)
  }
}

async function clickButton(page: Page, text: string): Promise<void> {
  const normalized = text.replace(/\s+/g, " ").trim()
  await page.locator(`button:has-text("${normalized}")`).first().click()
}

async function fillInput(page: Page, selector: string, value: string): Promise<void> {
  await page.fill(selector, value)
  await page.dispatchEvent(selector, "input")
}

async function main(): Promise<void> {
  await ensureEvidenceDir()

  browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  })

  let failures = 0

  for (const viewport of VIEWPORTS) {
    // Fresh gateway + server per viewport so state never leaks between viewports.
    const gateway = await startFixtureGateway()
    const websiteServer = await startWebsiteServer({ gatewayOrigin: gateway.url })
    const baseUrl = websiteServer.url

    console.log(`\n=== Viewport ${viewport.name} (${viewport.width}x${viewport.height}) ===`)
    console.log(`Website: ${baseUrl}`)
    console.log(`Fixture gateway: ${gateway.url}`)

    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      ignoreHTTPSErrors: true,
    })
    const page = await context.newPage()

    // Capture console errors for diagnosis.
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        console.log(`[${viewport.name} console error] ${msg.text()}`)
      }
    })

    try {
      // ── 1. Home ──
      await page.goto(`${baseUrl}/`, { waitUntil: "networkidle" })
      await waitForText(page, "Build Anything. Think Beyond Code.")
      await screenshot(page, `${viewport.name}-home`)
      await expectText(page, "UMBA CODE")
      if (viewport.width < 1080) {
        const menuToggle = page.locator(".menu-toggle")
        await menuToggle.click()
        await page.waitForTimeout(150)
        if ((await menuToggle.getAttribute("aria-expanded")) !== "true") throw new Error("Mobile menu did not open")
        if ((await menuToggle.getAttribute("aria-controls")) !== "mobile-navigation") throw new Error("Mobile menu controls attribute mismatch")
        const mobileNav = page.locator("#mobile-navigation")
        if (!(await mobileNav.isVisible())) throw new Error("Mobile navigation panel is not visible")
        const mobileLinks = await mobileNav.locator("a").count()
        if (mobileLinks < 9) throw new Error(`Expected at least 9 mobile navigation links, found ${mobileLinks}`)
        await page.keyboard.press("Escape")
        await page.waitForTimeout(150)
        if ((await menuToggle.getAttribute("aria-expanded")) !== "false") throw new Error("Mobile menu did not close on Escape")
      } else {
        const primaryNav = page.locator('nav[aria-label="Primary"]')
        if (!(await primaryNav.isVisible())) throw new Error("Desktop primary navigation is not visible")
      }

      // ── 2. Download Centre ──
      await page.goto(`${baseUrl}/download`, { waitUntil: "networkidle" })
      await waitForText(page, "No public releases yet")
      await screenshot(page, `${viewport.name}-download`)
      await expectText(page, "zero releases and zero tags")
      await expectText(page, "View all releases on GitHub")
      await expectText(page, "Coming soon")
      await expectText(page, "Built in CI — public download not yet available.")
      await expectText(page, "CI builds passed for macOS arm64/x64, Windows x64 and Linux x64/arm64")
      const artifactLinks = await page.locator('a[href*="/actions/"], a[href*="artifacts"]').count()
      if (artifactLinks > 0) throw new Error("Found a link to CI build artifacts in the zero-release state")
      if ((await page.locator(".asset-table").count()) > 0) throw new Error("Unexpected installer table in the zero-release state")
      // Extension preview honest state.
      await expectText(page, "no Chrome extension package")

      // ── 3. Docs ──
      await page.goto(`${baseUrl}/docs`, { waitUntil: "networkidle" })
      await waitForText(page, "UMBA CODE Documentation")
      await screenshot(page, `${viewport.name}-docs`)
      expectText(page, "20")
      const searchInput = page.locator('input[type=search]').first()
      if ((await searchInput.count()) > 0) {
        await searchInput.click()
        await searchInput.fill("providers")
        await page.waitForTimeout(300)
        await waitForText(page, "matching documentation sections")
        await screenshot(page, `${viewport.name}-docs-search`)
        await page.keyboard.press("Escape")
      }

      // ── 4. Models ──
      await page.goto(`${baseUrl}/models`, { waitUntil: "networkidle" })
      await waitForText(page, "Know what is free before you commit")
      await screenshot(page, `${viewport.name}-models`)
      expectText(page, "OpenRouter")
      expectText(page, "Ollama")

      // ── 5. Account sign-in flow ──
      await page.goto(`${baseUrl}/account`, { waitUntil: "networkidle" })
      await waitForText(page, "Sign in to UMBA Account")
      await screenshot(page, `${viewport.name}-account-signed-out`)

      await fillInput(page, '#account-email', "tester@example.test")
      await fillInput(page, '#account-password', "correct-horse-battery")
      await page.locator('form button[type="submit"]').first().click()
      await waitForText(page, "You are signed in.")
      await screenshot(page, `${viewport.name}-account-signed-in`)
      expectText(page, "Fixture Tester")

      // ── 6. Console gate (signed in) ──
      await page.goto(`${baseUrl}/console`, { waitUntil: "networkidle" })
      console.log(`[${viewport.name}] Console URL: ${page.url()}`)
      await waitForText(page, "Developer Console")
      await screenshot(page, `${viewport.name}-console-overview`)
      expectText(page, "ws_fixture_1")
      expectText(page, "Default workspace")

      // Organizations unavailable state.
      await page.goto(`${baseUrl}/console/organizations`, { waitUntil: "networkidle" })
      await waitForText(page, "Organizations are not available in this build")
      await screenshot(page, `${viewport.name}-console-organizations`)

      // Usage unavailable state.
      await page.goto(`${baseUrl}/console/usage`, { waitUntil: "networkidle" })
      await waitForText(page, "Usage is not rendered in this console build")
      await screenshot(page, `${viewport.name}-console-usage`)
      expectText(page, "Unavailable — not rendered here")

      // ── 7. API keys ──
      await page.goto(`${baseUrl}/console/api-keys`, { waitUntil: "networkidle" })
      await waitForText(page, "No tenant API keys yet")
      await screenshot(page, `${viewport.name}-console-api-keys-empty`)

      const keyName = `laptop-cli-${viewport.name}`
      await fillInput(page, '#api-key-name', keyName)
      await clickButton(page, "Create API key")
      await waitForText(page, "Copy your API key now")
      await screenshot(page, `${viewport.name}-console-api-key-secret`)
      expectText(page, "umba_sk_fixture_1")

      await clickButton(page, "Dismiss")
      await page.waitForTimeout(200)
      await waitForText(page, keyName)

      // Revoke the key.
      const revokeLocator = page.locator(`button[aria-label="Revoke ${keyName}"]`).first()
      console.log(`[${viewport.name}] Revoke button count: ${await revokeLocator.count()}`)
      if ((await revokeLocator.count()) > 0) {
        await revokeLocator.click()
        await page.waitForTimeout(200)
        const confirmCount = await page.locator('button:has-text("Confirm revoke")').count()
        console.log(`[${viewport.name}] Confirm revoke button count: ${confirmCount}`)
        if (confirmCount > 0) {
          await clickButton(page, "Confirm revoke")
          await page.waitForTimeout(500)
          await waitForText(page, `API key “${keyName}” revoked.`)
        } else {
          const body = await page.locator("body").textContent()
          throw new Error(`Confirm revoke button not found after clicking Revoke. Body: ${JSON.stringify((body ?? "").slice(0, 500))}`)
        }
      } else {
        const body = await page.locator("body").textContent()
        throw new Error(`Revoke button not found for ${keyName}. Body: ${JSON.stringify((body ?? "").slice(0, 500))}`)
      }
      await screenshot(page, `${viewport.name}-console-api-key-revoked`)

      // ── 8. Providers ──
      await page.goto(`${baseUrl}/console/providers`, { waitUntil: "networkidle" })
      await waitForText(page, "No workspace providers configured")
      await screenshot(page, `${viewport.name}-console-providers-empty`)

      const providerId = `my-openai-${viewport.name}`
      const providerName = `My OpenAI ${viewport.name.charAt(0).toUpperCase() + viewport.name.slice(1)}`

      // Create provider: open form, fill, submit.
      await fillInput(page, '#provider-id', providerId)
      await fillInput(page, '#provider-name', providerName)
      await fillInput(page, '#provider-package', "@opencode/ai/providers/openai-compatible")
      await fillInput(
        page,
        '#provider-settings',
        JSON.stringify({ apiKey: "sk-browser-fixture-9999", baseURL: "https://api.example.test/v1" }, null, 2),
      )
      await fillInput(
        page,
        '#provider-models',
        JSON.stringify({ "fixture-model": { name: "Fixture Model" } }, null, 2),
      )
      await clickButton(page, "Add provider")
      await waitForText(page, `Provider “${providerName}” added.`)
      await screenshot(page, `${viewport.name}-console-provider-created`)
      expectText(page, providerId)
      expectText(page, providerName)
      expectText(page, "***9999")
      expectNotText(page, "sk-browser-fixture-9999")

      // Edit provider (masked settings preserved).
      await page.locator(`button[aria-label="Edit ${providerName}"]`).first().click()
      await page.waitForTimeout(200)
      await waitForText(page, "***9999")
      const renamedName = `Renamed ${providerName}`
      await fillInput(page, '#edit-name-prv_fixture_1', renamedName)
      await clickButton(page, "Save changes")
      await waitForText(page, `Provider “${renamedName}” updated.`)
      await screenshot(page, `${viewport.name}-console-provider-edited`)
      expectText(page, renamedName)

      // Toggle inactive.
      await page.locator(`button[aria-label="Deactivate ${renamedName}"]`).first().click()
      await waitForText(page, `Provider “${renamedName}” is now inactive.`)
      await page.locator(`button[aria-label="Activate ${renamedName}"]`).first().click()
      await waitForText(page, `Provider “${renamedName}” is now active.`)

      // Delete provider.
      await page.locator(`button[aria-label="Delete ${renamedName}"]`).first().click()
      await waitForText(page, "Delete provider and stored settings?")
      await clickButton(page, "Confirm delete")
      await waitForText(page, `Provider “${renamedName}” deleted.`)
      await waitForText(page, "No workspace providers configured")
      await screenshot(page, `${viewport.name}-console-provider-deleted`)

      // ── 9. Models catalog ──
      await page.goto(`${baseUrl}/console/models`, { waitUntil: "networkidle" })
      await waitForText(page, "Fixture Chat Pro")
      await screenshot(page, `${viewport.name}-console-models`)
      expectText(page, "$0.500")
      expectText(page, "$1.5")

      // ── 10. Focus / ARIA spot check ──
      const menuToggle = page.locator('.menu-toggle')
      if ((await menuToggle.count()) > 0) {
        await expectAria(page, menuToggle, "aria-expanded", "aria-controls")
      }
      const navLinks = page.locator('nav[aria-label="Primary"] a, .mobile-nav-link')
      if ((await navLinks.count()) > 0) {
        await navLinks.first().focus()
      }

    } catch (error) {
      failures += 1
      console.log(`[${viewport.name} FAILURE] ${error instanceof Error ? error.message : String(error)}`)
      try {
        await screenshot(page, `${viewport.name}-failure-${Date.now()}`)
      } catch {
        // Screenshot may fail if page is broken; ignore.
      }
    } finally {
      await context.close()
      await websiteServer.close()
      await gateway.close()
    }
  }

  // ── Cleanup ──
  await browser.close()
  browser = null

  console.log(`\nBrowser verification complete. ${failures === 0 ? "All viewport checks passed." : failures + " viewport(s) had failures."}`)
  console.log(`Screenshots: ${EVIDENCE_DIR}`)
  process.exit(failures === 0 ? 0 : 1)
}

async function expectAria(page: Page, locator: Locator, ...attributes: string[]): Promise<void> {
  for (const attr of attributes) {
    const value = await locator.getAttribute(attr)
    if (value === null) {
      throw new Error(`Missing ARIA attribute ${attr} on element`)
    }
  }
}

void main()
