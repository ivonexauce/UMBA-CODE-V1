import { describe, expect, test } from "bun:test"
import { bootApp, type BootedApp, type DomApp } from "./dom"
import { RELEASES_API_URL, RELEASES_URL, REPO_URL } from "../src/data/site"
import { docs } from "../src/data/docs"
import { directoryEntries } from "../src/data/models"

async function withApp<T>(options: Parameters<typeof bootApp>[0], run: (app: BootedApp, dom: DomApp) => Promise<T>): Promise<T> {
  const app = await bootApp(options)
  try {
    return await run(app, app.dom)
  } finally {
    await app.close()
  }
}

function assertNoBrowserStorage(): void {
  expect(localStorage.length).toBe(0)
  expect(sessionStorage.length).toBe(0)
  expect(document.cookie).toBe("")
}

describe("Documentation pages", () => {
  test("index renders all docs, search shows live results and navigates to a matching section", async () => {
    await withApp({ gateway: false }, async (_app, dom) => {
      await dom.mount("/docs")
      expect(document.querySelector("h1")?.textContent).toBe("UMBA CODE Documentation")
      expect(document.querySelectorAll(".doc-card").length).toBe(docs.length)
      expect(docs.length).toBe(20)
      expect(document.querySelector(".docs-index-search input[type=search]")).not.toBeNull()

      const input = document.querySelector(".docs-index-search input[type=search]")
      await dom.setValue(input, "providers")
      await dom.waitFor(() => document.querySelectorAll(".docs-search-results li").length > 0, "docs search results")
      const results = document.querySelectorAll(".docs-search-results .search-result")
      expect(results.length).toBeGreaterThan(0)
      expect(results[0]!.textContent?.toLowerCase()).toContain("provider")
      const live = document.querySelector(".docs-index-search [role=status]")?.textContent ?? ""
      expect(live).toMatch(/\d+ matching documentation sections/)

      const firstLink = results[0]!
      await dom.click(firstLink)
      expect(dom.navigateCalls.length).toBe(1)
      expect(dom.navigateCalls[0]!.startsWith("/docs/")).toBe(true)

      await dom.setValue(input, "zzzz-unfindable-term")
      await dom.waitForText("No sections match “zzzz-unfindable-term”")
      assertNoBrowserStorage()
    })
  })

  test("article page shows breadcrumbs, pagination, account caveat and code copy without storage", async () => {
    await withApp({ gateway: false }, async (_app, dom) => {
      await dom.mount("/docs/umba-account")
      const breadcrumbs = Array.from(document.querySelectorAll(".breadcrumbs li")).map((item) => item.textContent?.trim())
      expect(breadcrumbs).toEqual(["Home", "Docs", "UMBA Account"])
      expect(document.querySelector("h1")?.textContent).toBe("UMBA Account")
      const callout = document.querySelector(".callout-important")
      expect(callout?.textContent).toContain("An account is not an AI allowance")
      expect(callout?.textContent).toContain("does not grant third-party AI provider access")
      expect(document.querySelector(".doc-pagination .doc-next")?.getAttribute("href")).toBe("/docs/desktop-auth")

      await dom.mount("/docs/api-keys")
      await dom.waitFor(() => document.querySelector(".prose .copy-button") !== null, "copy button")
      const copyButton = document.querySelector(".prose .copy-button") as HTMLElement
      await dom.click(copyButton)
      await dom.waitFor(() => dom.copiedText.length === 1, "clipboard copy")
      expect(dom.copiedText[0]).toContain("POST")
      expect(document.querySelector(".prose .copy-button")?.textContent).toContain("Copied")
      assertNoBrowserStorage()
    })
  })
})

describe("Models directory", () => {
  test("search and category chips filter real entries and reset cleanly", async () => {
    await withApp({ gateway: false }, async (_app, dom) => {
      await dom.mount("/models")
      expect(document.querySelector("h1")?.textContent).toBe("Know what is free before you commit")
      expect(document.querySelectorAll(".model-card").length).toBe(directoryEntries.length)
      expect(document.querySelector(".result-count")?.textContent).toContain(`Showing ${directoryEntries.length} of ${directoryEntries.length} access options`)

      const chips = Array.from(document.querySelectorAll(".filter-chip")) as HTMLButtonElement[]
      const freeHosted = chips.find((chip) => chip.textContent?.startsWith("Free hosted"))
      expect(freeHosted).toBeTruthy()
      await dom.click(freeHosted!)
      await dom.waitFor(
        () => (document.querySelector(".result-count")?.textContent ?? "").includes("in Free hosted inference"),
        "free hosted filter result count",
      )
      const cardsAfterFilter = document.querySelectorAll(".model-card")
      expect(cardsAfterFilter.length).toBeGreaterThan(0)
      expect(cardsAfterFilter.length).toBeLessThan(directoryEntries.length)
      expect(document.body.textContent).toContain("OpenRouter")

      const search = document.querySelector("#model-search")
      await dom.setValue(search, "zzzz-unmatched-provider")
      await dom.waitForText("No access options match those filters")
      expect(document.querySelectorAll(".model-card").length).toBe(0)
      await dom.click(dom.findButton("Reset filters"))
      await dom.waitFor(() => document.querySelectorAll(".model-card").length === directoryEntries.length, "filters reset")
      expect((document.querySelector("#model-search") as HTMLInputElement).value).toBe("")

      await dom.setValue(search, "Ollama")
      await dom.waitFor(() => document.querySelectorAll(".model-card").length === 1, "text search filter")
      expect(document.querySelector(".model-card")?.textContent).toContain("Ollama")

      const sourceLinks = Array.from(document.querySelectorAll(".model-card .source-links a"))
      expect(sourceLinks.length).toBeGreaterThan(0)
      for (const link of sourceLinks) {
        expect(link.getAttribute("target")).toBe("_blank")
        expect(link.getAttribute("rel")).toContain("noopener")
        expect(link.getAttribute("href")).toMatch(/^https:\/\//)
      }
      assertNoBrowserStorage()
    })
  })
})

function githubFetch(handler: (url: string, init?: RequestInit) => Response | Promise<Response>): typeof fetch {
  const stub = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url
    if (url !== RELEASES_API_URL) throw new Error(`Unexpected network request in test: ${url}`)
    return handler(url, init)
  }
  return stub as typeof fetch
}

const releaseFixturePayload = [
  {
    tag_name: "v9.9.9-test",
    name: "Fixture Release 9.9.9 (test only)",
    html_url: "https://github.com/ivonexauce/UMBA-CODE-V1/releases/tag/v9.9.9-test",
    published_at: "2026-12-19T12:00:00Z",
    prerelease: true,
    draft: false,
    body: "Test-only release notes. No production build is described by this fixture.",
    assets: [
      {
        name: "UMBA-CODE-9.9.9-test-macos-arm64.dmg",
        browser_download_url: "https://example.invalid/UMBA-CODE-9.9.9-test-macos-arm64.dmg",
        size: 123456789,
        content_type: "application/octet-stream",
        download_count: 0,
      },
      {
        name: "UMBA-CODE-9.9.9-test-windows-x64.exe",
        browser_download_url: "https://example.invalid/UMBA-CODE-9.9.9-test-windows-x64.exe",
        size: 98765432,
        content_type: "application/octet-stream",
        download_count: 0,
      },
      {
        name: "SHA256SUMS.txt",
        browser_download_url: "https://example.invalid/SHA256SUMS.txt",
        size: 2048,
        content_type: "text/plain",
        download_count: 0,
      },
      {
        name: "UMBA-CODE-9.9.9-test-macos-arm64.dmg.sig",
        browser_download_url: "https://example.invalid/UMBA-CODE-9.9.9-test-macos-arm64.dmg.sig",
        size: 512,
        content_type: "application/octet-stream",
        download_count: 0,
      },
    ],
  },
]

describe("Download Centre", () => {
  test("shows the honest zero-release state when GitHub returns no releases", async () => {
    await withApp({ gateway: false }, async (_app, dom) => {
      const calls: Array<{ accept: string | null }> = []
      dom.setFetch(
        githubFetch((_url, init) => {
          calls.push({ accept: new Headers(init?.headers).get("accept") })
          return new Response("[]", { status: 200, headers: { "content-type": "application/json" } })
        }),
      )
      await dom.mount("/download")
      await dom.waitForText("No public releases yet")
      expect(calls.length).toBe(1)
      expect(calls[0]!.accept).toBe("application/vnd.github+json")
      expect(document.body.textContent).toContain("zero releases and zero tags")
      const cards = Array.from(document.querySelectorAll(".platform-card"))
      expect(cards.length).toBe(3)
      for (const card of cards) {
        expect(card.querySelector(".badge")?.textContent).toBe("Coming soon")
        expect(card.textContent).toContain("Built in CI — public download not yet available.")
      }
      expect(document.body.textContent).toContain("CI builds passed for macOS arm64/x64, Windows x64 and Linux x64/arm64")
      expect(document.body.textContent).toContain("CI build artifacts are not public downloads")
      expect(document.querySelector(".asset-table")).toBeNull()
      expect(document.querySelectorAll('.download-live-panel a[href*="/actions/"]').length).toBe(0)
      expect(document.querySelectorAll('.download-live-panel a[href*="artifacts"]').length).toBe(0)
      const panelHrefs = Array.from(document.querySelectorAll(".download-live-panel a")).map((anchor) => anchor.getAttribute("href"))
      expect(panelHrefs.length).toBeGreaterThan(0)
      expect(
        panelHrefs.every((href) => href === RELEASES_URL || href === REPO_URL || (href?.startsWith("/") ?? false)),
      ).toBe(true)
      const releaseLinks = Array.from(document.querySelectorAll(".download-live-panel a")).filter(
        (anchor) => anchor.textContent?.includes("View all releases on GitHub"),
      )
      expect(releaseLinks.length).toBeGreaterThan(0)
      expect(releaseLinks[0]!.getAttribute("href")).toBe(RELEASES_URL)
      expect(releaseLinks[0]!.getAttribute("target")).toBe("_blank")
      assertNoBrowserStorage()
    })
  })

  test("shows a rate-limit error state, keeps platform cards Unavailable and recovers on retry", async () => {
    await withApp({ gateway: false }, async (_app, dom) => {
      let calls = 0
      dom.setFetch(
        githubFetch(() => {
          calls += 1
          if (calls === 1) {
            return new Response(JSON.stringify({ message: "API rate limit exceeded" }), {
              status: 403,
              headers: { "content-type": "application/json", "x-ratelimit-remaining": "0" },
            })
          }
          return new Response("[]", { status: 200, headers: { "content-type": "application/json" } })
        }),
      )
      await dom.mount("/download")
      await dom.waitForText("GitHub Releases could not be loaded")
      expect(document.body.textContent).toContain("GitHub's public API rate limit was reached")
      expect(Array.from(document.querySelectorAll(".platform-card .badge")).map((badge) => badge.textContent)).toEqual([
        "Unavailable",
        "Unavailable",
        "Unavailable",
      ])
      const directLink = Array.from(document.querySelectorAll(".state-panel a")).find((anchor) =>
        anchor.textContent?.includes("Open GitHub Releases"),
      )
      expect(directLink?.getAttribute("href")).toBe(RELEASES_URL)
      await dom.click(dom.findButton("Try again"))
      await dom.waitForText("No public releases yet")
      expect(calls).toBe(2)
      assertNoBrowserStorage()
    })
  })

  test("renders real release asset metadata, verification files and platform filter from a test-only GitHub payload", async () => {
    await withApp({ gateway: false }, async (_app, dom) => {
      dom.setFetch(
        githubFetch(
          () =>
            new Response(JSON.stringify(releaseFixturePayload), {
              status: 200,
              headers: { "content-type": "application/json" },
            }),
        ),
      )
      await dom.mount("/download")
      await dom.waitForText("Fixture Release 9.9.9 (test only)")
      expect(document.querySelector(".tag-chip")?.textContent).toBe("v9.9.9-test")
      expect(document.body.textContent).toContain("Pre-release")
      expect(document.body.textContent).toContain("Published 19 December 2026")

      const cardBadges = Array.from(document.querySelectorAll(".platform-card")).map((card) => card.querySelector(".badge")?.textContent)
      expect(cardBadges).toEqual(["1 artifact", "1 artifact", "Coming soon"])
      expect(document.querySelector(".release-notes-body")?.textContent).toContain("Test-only release notes")
      expect(document.querySelector('a[href="https://example.invalid/SHA256SUMS.txt"]')).not.toBeNull()
      expect(document.querySelector('a[href="https://example.invalid/UMBA-CODE-9.9.9-test-macos-arm64.dmg.sig"]')).not.toBeNull()

      await dom.click(dom.findButton("Windows"))
      await dom.waitForText("UMBA-CODE-9.9.9-test-windows-x64.exe")
      const windowsLinks = Array.from(document.querySelectorAll(".asset-table a")).map((a) => a.getAttribute("href"))
      expect(windowsLinks).toContain("https://example.invalid/UMBA-CODE-9.9.9-test-windows-x64.exe")
      expect(windowsLinks).not.toContain("https://example.invalid/UMBA-CODE-9.9.9-test-macos-arm64.dmg")
      expect(document.querySelector(".asset-table")?.textContent).toContain("SHA256SUMS.txt")

      await dom.click(dom.findButton("macOS"))
      await dom.waitForText("UMBA-CODE-9.9.9-test-macos-arm64.dmg")
      const macLinks = Array.from(document.querySelectorAll(".asset-table a")).map((a) => a.getAttribute("href"))
      expect(macLinks).toContain("https://example.invalid/UMBA-CODE-9.9.9-test-macos-arm64.dmg")
      expect(macLinks).not.toContain("https://example.invalid/UMBA-CODE-9.9.9-test-windows-x64.exe")
      expect(document.querySelector(".asset-table")?.textContent).not.toContain("UMBA-CODE-9.9.9-test-windows-x64.exe")
      assertNoBrowserStorage()
    })
  })
})
