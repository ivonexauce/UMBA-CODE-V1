import { describe, expect, test } from "bun:test"
import { Fragment, createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import {
  ApiError,
  extractOneTimeSecret,
  normalizeApiKeyList,
  normalizeApiKey,
  normalizeCatalogModel,
  parseAccountSession,
  parseJsonObjectInput,
  RESERVED_PROVIDER_IDS,
  validateProviderFormBasics,
} from "../src/lib/api"
import {
  assetArchitecture,
  assetFormat,
  assetKind,
  assetPlatform,
  architectureLabel,
  detectArchitecture,
  detectOperatingSystem,
  normalizeArchitecture,
  parseGithubReleases,
  primaryAssetsForPlatform,
  releaseForOperatingSystem,
  sortAssetsForDevice,
  verificationAssets,
} from "../src/lib/releases"
import { formatBytes, formatDateLabel, normalizePath, splitHash } from "../src/lib/format"
import { docHeadings, docs, docCategories, docsByCategory, getAdjacentDocs, getDoc, slugifyHeading } from "../src/data/docs"
import { searchDocs, searchHref, totalDocWords } from "../src/lib/docs-search"
import { directoryEntries, directoryVerified, modelCategories, retiredServices, searchDirectory } from "../src/data/models"
import { renderInline, renderPlainParagraphs } from "../src/lib/markdown"
import {
  canonicalUrl,
  consoleRoutes,
  getRouteMeta,
  prerenderPaths,
  publicRoutes,
  renderHead,
  renderRobots,
  renderSitemap,
  structuredData,
  structuredDataScript,
} from "../src/lib/seo"
import { COMPANY_URL, consoleNav, footerSections, primaryNav, RELEASES_API_URL, RELEASES_URL, REPO_URL, SITE_URL } from "../src/data/site"

const GITHUB_FIXTURE = [
  {
    tag_name: "v1.2.0",
    name: "UMBA CODE 1.2.0",
    html_url: "https://github.com/ivonexauce/UMBA-CODE-V1/releases/tag/v1.2.0",
    published_at: "2026-12-15T10:00:00Z",
    prerelease: false,
    draft: false,
    body: "Stable test release notes.",
    assets: [
      { name: "umba-code_1.2.0_aarch64.dmg", browser_download_url: "https://example.test/a.dmg", size: 123_456_789, content_type: "application/x-apple-diskimage", download_count: 12 },
      { name: "umba-code_1.2.0_x64-setup.exe", browser_download_url: "https://example.test/b.exe", size: 98_765_432, content_type: "application/vnd.microsoft.portable-executable" },
      { name: "umba-code_1.2.0_amd64.AppImage", browser_download_url: "https://example.test/c.AppImage", size: 150_000_000 },
      { name: "umba-code_1.2.0_amd64.deb", browser_download_url: "https://example.test/d.deb", size: 80_000_000 },
      { name: "umba-code-linux-aarch64.tar.gz", browser_download_url: "https://example.test/e.tar.gz", size: 70_000_000 },
      { name: "umba-code_1.2.0_checksums.txt", browser_download_url: "https://example.test/checksums.txt", size: 512 },
      { name: "umba-code_1.2.0_amd64.deb.sig", browser_download_url: "https://example.test/d.deb.sig", size: 256 },
      { name: "broken-asset-without-url", size: 1 },
    ],
  },
  {
    tag_name: "v1.3.0-beta.1",
    name: "1.3.0 beta 1",
    html_url: "https://github.com/ivonexauce/UMBA-CODE-V1/releases/tag/v1.3.0-beta.1",
    published_at: "2026-12-18T10:00:00Z",
    prerelease: true,
    draft: false,
    body: "",
    assets: [],
  },
  {
    tag_name: "v2.0.0-draft",
    name: "Draft release",
    published_at: "2026-12-19T10:00:00Z",
    draft: true,
    assets: [],
  },
  { name: "missing-tag", draft: false },
]

describe("releases parsing", () => {
  test("detects operating systems from platform and user agent", () => {
    expect(detectOperatingSystem({ platform: "MacIntel", userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)" })).toBe("macos")
    expect(detectOperatingSystem({ platform: "Win32", userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" })).toBe("windows")
    expect(detectOperatingSystem({ platform: "Linux x86_64", userAgent: "Mozilla/5.0 (X11; Linux x86_64)" })).toBe("linux")
    expect(detectOperatingSystem({ platform: "FreeBSD", userAgent: "Custom" })).toBe("unknown")
    expect(detectOperatingSystem({ userAgentDataPlatform: "macOS", platform: "Linux", userAgent: "" })).toBe("macos")
  })

  test("detects CPU architecture from normalized tokens, UA hints and user agents", () => {
    expect(normalizeArchitecture(" aarch64 ")).toBe("arm64")
    expect(normalizeArchitecture("AMD64")).toBe("x64")
    expect(normalizeArchitecture("i686")).toBe("x86")
    expect(normalizeArchitecture("armv7l")).toBe("unknown")
    expect(normalizeArchitecture("armhf")).toBe("arm")
    expect(normalizeArchitecture("")).toBe("unknown")
    expect(detectArchitecture({ architecture: "arm" })).toBe("arm")
    expect(detectArchitecture({ architecture: "arm64" })).toBe("arm64")
    expect(detectArchitecture({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36" })).toBe("unknown")
    expect(detectArchitecture({ userAgent: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36" })).toBe("x64")
    expect(detectArchitecture({ userAgent: "Mozilla/5.0 (X11; Linux aarch64) AppleWebKit/537.36" })).toBe("arm64")
    expect(detectArchitecture({ userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" })).toBe("x64")
    expect(architectureLabel("arm64")).toBe("arm64")
    expect(architectureLabel("unknown")).toBe("architecture unknown")
  })

  test("orders matching OS and architecture artifacts first without hiding other platforms", () => {
    const stable = parseGithubReleases(GITHUB_FIXTURE).find((release) => release.tag === "v1.2.0")!
    const macAssets = releaseForOperatingSystem(stable, "macos")
    expect(sortAssetsForDevice(macAssets, "macos", "arm64").map((asset) => asset.name)).toEqual([
      "umba-code_1.2.0_aarch64.dmg",
      "umba-code_1.2.0_checksums.txt",
      "umba-code_1.2.0_amd64.deb.sig",
    ])
    const linuxAssets = releaseForOperatingSystem(stable, "linux")
    expect(sortAssetsForDevice(linuxAssets, "linux", "arm64").map((asset) => asset.name)).toEqual([
      "umba-code-linux-aarch64.tar.gz",
      "umba-code_1.2.0_amd64.AppImage",
      "umba-code_1.2.0_amd64.deb",
      "umba-code_1.2.0_checksums.txt",
      "umba-code_1.2.0_amd64.deb.sig",
    ])
    expect(sortAssetsForDevice(stable.assets, "unknown", "unknown")).toBe(stable.assets)
  })

  test("classifies asset names for platform, architecture, format and kind", () => {
    expect(assetPlatform("umba-code_1.2.0_aarch64.dmg")).toBe("macos")
    expect(assetPlatform("umba-code_1.2.0_x64-setup.exe")).toBe("windows")
    expect(assetPlatform("umba-code_1.2.0_amd64.AppImage")).toBe("linux")
    expect(assetPlatform("umba-code_1.2.0_amd64.deb")).toBe("linux")
    expect(assetPlatform("umba-code_1.2.0_checksums.txt")).toBe("any")
    expect(assetPlatform("umba-code_1.2.0_amd64.deb.sig")).toBe("any")

    expect(assetArchitecture("umba-code_1.2.0_aarch64.dmg")).toBe("arm64")
    expect(assetArchitecture("umba-code_1.2.0_x64-setup.exe")).toBe("x64")
    expect(assetArchitecture("umba-code_1.2.0_amd64.AppImage")).toBe("x64")
    expect(assetArchitecture("umba-code_1.2.0_universal.dmg")).toBe("universal")
    expect(assetArchitecture("umba-code_1.2.0.dmg")).toBe("unspecified")

    expect(assetFormat("umba-code-linux-aarch64.tar.gz")).toBe("tar.gz")
    expect(assetFormat("umba-code_1.2.0_aarch64.dmg")).toBe("DMG")
    expect(assetFormat("umba-code_1.2.0_amd64.deb.sig")).toBe("Signature")
    expect(assetFormat("umba-code_1.2.0_checksums.txt")).toBe("Text")

    expect(assetKind("umba-code_1.2.0_aarch64.dmg")).toBe("installer")
    expect(assetKind("umba-code_1.2.0_amd64.deb")).toBe("installer")
    expect(assetKind("umba-code-linux-aarch64.tar.gz")).toBe("archive")
    expect(assetKind("umba-code_1.2.0_checksums.txt")).toBe("checksum")
    expect(assetKind("umba-code_1.2.0_amd64.deb.sig")).toBe("signature")
    expect(assetKind("notes.json")).toBe("other")
  })

  test("parses GitHub releases, excludes drafts, sorts newest first and drops malformed rows", () => {
    const releases = parseGithubReleases(GITHUB_FIXTURE)
    expect(releases.map((release) => release.tag)).toEqual(["v1.3.0-beta.1", "v1.2.0"])
    expect(releases[0]!.prerelease).toBe(true)
    expect(releases[1]!.name).toBe("UMBA CODE 1.2.0")
    expect(releases[1]!.publishedAt).toBe("2026-12-15T10:00:00Z")
    expect(releases[1]!.notes).toBe("Stable test release notes.")
    expect(releases[1]!.assets).toHaveLength(7)
    const checksums = releases[1]!.assets.find((asset) => asset.kind === "checksum")
    expect(checksums).toMatchObject({ name: "umba-code_1.2.0_checksums.txt", platform: "any", architecture: "unspecified" })
    const dmg = releases[1]!.assets.find((asset) => asset.name.endsWith(".dmg"))
    expect(dmg).toMatchObject({ platform: "macos", architecture: "arm64", format: "DMG", kind: "installer", size: 123_456_789, downloadCount: 12 })
    expect(releases[1]!.assets.some((asset) => asset.size === 1 && asset.name === "broken-asset-without-url")).toBe(false)
    expect(parseGithubReleases({ message: "Not Found" })).toEqual([])
    expect(parseGithubReleases(null)).toEqual([])
  })

  test("filters release assets by platform and groups verification files", () => {
    const stable = parseGithubReleases(GITHUB_FIXTURE).find((release) => release.tag === "v1.2.0")!
    const mac = releaseForOperatingSystem(stable, "macos").map((asset) => asset.name)
    expect(mac).toEqual(["umba-code_1.2.0_aarch64.dmg", "umba-code_1.2.0_checksums.txt", "umba-code_1.2.0_amd64.deb.sig"])
    expect(primaryAssetsForPlatform(stable, "windows").map((asset) => asset.name)).toEqual(["umba-code_1.2.0_x64-setup.exe"])
    expect(primaryAssetsForPlatform(stable, "linux").map((asset) => asset.name)).toEqual([
      "umba-code_1.2.0_amd64.AppImage",
      "umba-code_1.2.0_amd64.deb",
      "umba-code-linux-aarch64.tar.gz",
    ])
    expect(primaryAssetsForPlatform(stable, "macos").map((asset) => asset.name)).toEqual(["umba-code_1.2.0_aarch64.dmg"])
    expect(primaryAssetsForPlatform(stable, "unknown")).toEqual([])
    expect(releaseForOperatingSystem(stable, "unknown").map((asset) => asset.name)).toContain("umba-code_1.2.0_x64-setup.exe")
    const verification = verificationAssets(stable)
    expect(verification.checksums.map((asset) => asset.name)).toEqual(["umba-code_1.2.0_checksums.txt"])
    expect(verification.signatures.map((asset) => asset.name)).toEqual(["umba-code_1.2.0_amd64.deb.sig"])
  })
})

describe("format helpers", () => {
  test("normalizes paths and splits hashes", () => {
    expect(normalizePath("")).toBe("/")
    expect(normalizePath("/docs//introduction/?q=1#x")).toBe("/docs/introduction")
    expect(normalizePath("models/")).toBe("/models")
    expect(splitHash("/docs/api-keys#one-time-secret-handling")).toEqual({ path: "/docs/api-keys", hash: "one-time-secret-handling" })
    expect(splitHash("/download")).toEqual({ path: "/download", hash: "" })
    expect(splitHash("#section")).toEqual({ path: "/", hash: "section" })
  })

  test("formats dates and byte sizes deterministically", () => {
    expect(formatDateLabel("2026-12-20T10:00:00Z")).toBe("20 December 2026")
    expect(formatDateLabel("not-a-date")).toBe("not-a-date")
    expect(formatBytes(0)).toBe("0 B")
    expect(formatBytes(512)).toBe("512 B")
    expect(formatBytes(2048)).toBe("2.0 KB")
    expect(formatBytes(123_456_789)).toBe("118 MB")
  })
})

describe("API normalizers and validators", () => {
  test("parses account sessions and reports missing shapes", () => {
    const session = parseAccountSession({
      user: { id: "u1", name: "Tester", email: "t@example.test", emailVerified: true, ignored: "x" },
      session: { id: "s1", expiresAt: "2027-01-01T00:00:00Z", token: "never-return-this" },
    })
    expect(session).toEqual({
      user: { id: "u1", name: "Tester", email: "t@example.test", emailVerified: true },
      session: { id: "s1", expiresAt: "2027-01-01T00:00:00Z" },
    })
    expect(parseAccountSession(null)).toBeNull()
    expect(parseAccountSession({ session: {} })).toBeNull()
    expect(parseAccountSession({ user: { id: "u1" } })).toEqual({ user: { id: "u1" } })
  })

  test("normalizes catalog models, keys and one-time secrets without inventing data", () => {
    expect(normalizeCatalogModel({ id: "vendor/model", display_name: "Model", provider: "Vendor", providerID: "vendor", supports_tools: false, prompt_usd_per_1m: 1.25 })).toEqual({
      id: "vendor/model",
      display_name: "Model",
      provider: "Vendor",
      providerID: "vendor",
      supports_tools: false,
      supports_streaming: true,
      prompt_usd_per_1m: 1.25,
      completion_usd_per_1m: 0,
    })
    expect(normalizeCatalogModel({ display_name: "missing id" })).toBeNull()

    const key = normalizeApiKey({ id: "k1", name: "laptop", scopes: ["llm:read", 7], prefix: "umba_sk_x", created_at: 100, extra: "ignored" })
    expect(key).toEqual({
      id: "k1",
      name: "laptop",
      prefix: "umba_sk_x",
      scopes: ["llm:read"],
      created_at: 100,
      last_used_at: null,
      expires_at: null,
      revoked_at: null,
      tenant_id: undefined,
      created_by: undefined,
    })
    expect(normalizeApiKey({ prefix: "no-id" })).toBeNull()
    expect(normalizeApiKeyList({ keys: [{ id: "a" }, { bad: true }] })).toHaveLength(1)
    expect(normalizeApiKeyList({ data: [{ id: "b" }] }).map((item) => item.id)).toEqual(["b"])
    expect(normalizeApiKeyList([{ id: "c" }]).map((item) => item.id)).toEqual(["c"])
    expect(normalizeApiKeyList({ nope: [] })).toEqual([])

    expect(extractOneTimeSecret({ value: "v", api_key: "a", key: "k" })).toBe("v")
    expect(extractOneTimeSecret({ api_key: "a", key: "k" })).toBe("a")
    expect(extractOneTimeSecret({ key: "k" })).toBe("k")
    expect(extractOneTimeSecret({ key: { secret: "nested" } })).toBeNull()
    expect(extractOneTimeSecret("plain")).toBeNull()
  })

  test("validates provider inputs and JSON object fields", () => {
    expect(validateProviderFormBasics({ provider_id: "my-openai", package: "@opencode/ai/providers/openai-compatible" })).toBeNull()
    expect(validateProviderFormBasics({ provider_id: "My_OpenAI", package: "@opencode/ai/providers/openai-compatible" })).toContain("lowercase slug")
    expect(validateProviderFormBasics({ provider_id: "backai", package: "@opencode/ai/providers/openai-compatible" })).toContain("reserved")
    for (const reserved of RESERVED_PROVIDER_IDS) {
      expect(validateProviderFormBasics({ provider_id: reserved, package: "@opencode/ai/providers/openai-compatible" })).not.toBeNull()
    }
    expect(validateProviderFormBasics({ provider_id: "my-openai", package: "openai" })).toContain("@opencode/ai/providers/<name>")
    expect(parseJsonObjectInput("", "Settings")).toEqual({ value: {} })
    expect(parseJsonObjectInput('{"api_key":"sk-1"}', "Settings")).toEqual({ value: { api_key: "sk-1" } })
    expect(parseJsonObjectInput("[1,2]", "Models")).toEqual({ error: "Models must be a JSON object." })
    expect(parseJsonObjectInput("{bad", "Models")).toEqual({ error: "Models is not valid JSON." })
    expect(new ApiError("unavailable", 0, "X", "down").unavailable).toBe(true)
    expect(new ApiError("http", 400, "VALIDATION_FAILED", "bad").unavailable).toBe(false)
  })
})

describe("documentation content and search", () => {
  test("ships the twenty required sections in order with unique slugs and headings", () => {
    expect(docs).toHaveLength(20)
    expect(docs.map((doc) => doc.slug)).toEqual([
      "introduction",
      "getting-started",
      "desktop-app",
      "workspace-projects",
      "sessions-agents",
      "models-catalog",
      "providers-byok",
      "free-ai",
      "api-keys",
      "cli",
      "gateway-api",
      "umba-account",
      "desktop-auth",
      "console",
      "browser-extension",
      "deployment",
      "security-privacy",
      "limitations",
      "troubleshooting",
      "faq",
    ])
    expect(new Set(docs.map((doc) => doc.slug)).size).toBe(20)
    expect(docsByCategory()).toHaveLength(docCategories.length)
    expect(docsByCategory().flatMap((group) => group.docs)).toHaveLength(20)
    for (const doc of docs) {
      expect(doc.title.length).toBeGreaterThan(0)
      expect(doc.description.length).toBeGreaterThan(20)
      expect(doc.blocks.length).toBeGreaterThan(3)
      expect(doc.updated).toBe("2026-12-26")
      const headings = docHeadings(doc).map((heading) => heading.id)
      expect(new Set(headings).size).toBe(headings.length)
      expect(totalDocWords(doc)).toBeGreaterThan(50)
    }
    expect(getDoc("introduction")?.title).toBe("Introduction")
    expect(getDoc("does-not-exist")).toBeUndefined()
    expect(getAdjacentDocs("introduction")).toMatchObject({ previous: null, next: { slug: "getting-started" } })
    expect(getAdjacentDocs("faq")).toMatchObject({ previous: { slug: "troubleshooting" }, next: null })
    expect(getAdjacentDocs("missing")).toEqual({ previous: null, next: null })
  })

  test("documents only implemented behavior and explicit limitations", () => {
    const limitations = getDoc("limitations")!
    const text = JSON.stringify(limitations)
    expect(text).toContain("No public")
    expect(text).toMatch(/installer|release/i)
    expect(text).toContain("CI builds passed for macOS arm64/x64, Windows x64 and Linux x64/arm64")
    expect(text).toContain("CI artifacts are not public installers")
    const desktop = JSON.stringify(getDoc("desktop-app"))
    expect(desktop).toContain("CI build passed")
    expect(desktop).not.toContain("Not built or tested on this host")
    const extension = JSON.stringify(getDoc("browser-extension"))
    expect(extension).toContain("no Chrome extension")
    const account = JSON.stringify(getDoc("umba-account"))
    expect(account).toContain("does not")
    expect(account).toMatch(/third-party|quota|credit/i)
    const keys = JSON.stringify(getDoc("api-keys"))
    expect(keys).toContain("llm:read")
    expect(keys).toContain("one-time")
    const providers = JSON.stringify(getDoc("providers-byok"))
    expect(providers).toContain("@opencode/ai/providers/")
    expect(providers).toContain("***")
  })

  test("searchDocs finds anchored sections, ranks title matches and returns nothing for blank or unknown queries", () => {
    expect(searchDocs("")).toEqual([])
    expect(searchDocs("   ")).toEqual([])
    expect(searchDocs("zzzzquantumzzz")).toEqual([])
    const keys = searchDocs("one-time secret")
    expect(keys.length).toBeGreaterThan(0)
    expect(keys.some((result) => result.slug === "api-keys" && result.headingAnchor)).toBe(true)
    const hrefs = keys.map(searchHref)
    expect(hrefs.some((href) => href.startsWith("/docs/api-keys"))).toBe(true)
    const provider = searchDocs("providers")
    expect(provider[0]!.slug).toBe("providers-byok")
    expect(provider.some((result) => result.slug === "providers-byok" && result.headingAnchor === "provider-endpoints")).toBe(true)
    const pkce = searchDocs("PKCE")
    expect(pkce.some((result) => result.slug === "desktop-auth")).toBe(true)
    expect(searchDocs("one-time qqqq")).toEqual([])
    const combined = searchDocs("workspace providers")
    expect(combined.some((result) => result.slug === "providers-byok")).toBe(true)
    for (const result of combined) {
      expect(result.snippet.length).toBeLessThanOrEqual(184)
      expect(result.score).toBeGreaterThan(0)
    }
    expect(slugifyHeading("What the API returns (v1)")).toBe("what-the-api-returns-v1")
  })
})

describe("models directory", () => {
  test("contains dated, sourced entries across every access category", () => {
    expect(directoryEntries).toHaveLength(11)
    expect(directoryEntries.every((entry) => entry.verified === directoryVerified)).toBe(true)
    expect(directoryVerified).toBe("2026-12-20")
    const counts = Object.fromEntries(modelCategories.map((category) => [category.id, directoryEntries.filter((entry) => entry.category === category.id).length]))
    expect(counts).toEqual({ "open-source": 1, "free-hosted": 1, "free-trial": 2, "limited-free-tier": 3, paid: 4 })
    for (const entry of directoryEntries) {
      expect(entry.sources.length).toBeGreaterThan(0)
      for (const source of entry.sources) {
        expect(source.url.startsWith("https://")).toBe(true)
        expect(source.label.length).toBeGreaterThan(2)
      }
      expect(entry.facts.length).toBeGreaterThan(0)
      expect(entry.caveats.length).toBeGreaterThan(0)
      expect(entry.summary.length).toBeGreaterThan(30)
    }
    expect(retiredServices.map((service) => service.provider)).toContain("GitHub Models")
    expect(retiredServices[0]!.status).toContain("Retired")
    expect(new Set(directoryEntries.map((entry) => entry.id)).size).toBe(directoryEntries.length)
  })

  test("searchDirectory filters by category and text without case sensitivity", () => {
    expect(searchDirectory(directoryEntries, "", "all")).toHaveLength(11)
    expect(searchDirectory(directoryEntries, "", "free-trial")).toHaveLength(2)
    expect(searchDirectory(directoryEntries, "OPENROUTER", "all").map((entry) => entry.id)).toEqual(["openrouter-free"])
    expect(searchDirectory(directoryEntries, "free trial", "all").length).toBeGreaterThan(0)
    expect(searchDirectory(directoryEntries, "zzzzquantum", "all")).toEqual([])
    expect(searchDirectory(directoryEntries, "openrouter", "paid")).toEqual([])
  })

  test("never labels a trial credit as a recurring free tier", () => {
    const trial = directoryEntries.filter((entry) => entry.category === "free-trial")
    for (const entry of trial) {
      const text = `${entry.accessLabel} ${entry.summary} ${entry.caveats.join(" ")}`.toLowerCase()
      expect(text).toMatch(/trial|not a permanently free|not a permanent free|credit/)
    }
    const paid = directoryEntries.filter((entry) => entry.category === "paid")
    expect(paid.length).toBe(4)
  })
})

describe("markdown renderer", () => {
  const html = (nodes: ReturnType<typeof renderInline>) => renderToStaticMarkup(createElement(Fragment, null, nodes))

  test("renders safe inline formatting and drops unsafe links", () => {
    expect(html(renderInline("Plain **bold** and `code` and [docs](/docs) and [site](https://example.test)"))).toBe(
      'Plain <strong>bold</strong> and <code class="inline-code">code</code> and <a href="/docs">docs</a> and <a href="https://example.test" target="_blank" rel="noopener noreferrer">site</a>',
    )
    expect(html(renderInline("[click](javascript:alert)"))).toBe("click")
    expect(html(renderPlainParagraphs("First **one**.\n\nSecond."))).toBe("<p>First <strong>one</strong>.</p><p>Second.</p>")
  })
})

describe("SEO metadata and routes", () => {
  test("defines public, console and prerender paths", () => {
    expect(prerenderPaths).toHaveLength(42)
    expect(new Set(prerenderPaths).size).toBe(42)
    expect(prerenderPaths).toContain("/404")
    expect(prerenderPaths).toContain("/account")
    expect(prerenderPaths.filter((path) => path !== "/404")).toHaveLength(41)
    expect(consoleRoutes).toHaveLength(9)
    expect(consoleNav).toHaveLength(9)
    expect(prerenderPaths).not.toContain("/legal/cookies")
    for (const route of publicRoutes) expect(prerenderPaths).toContain(route.path)
    expect(publicRoutes).toHaveLength(31)
    expect(publicRoutes.map((route) => route.path)).not.toContain("/account")
    for (const required of ["/", "/download", "/docs", "/developers", "/models", "/free-ai", "/pricing"]) {
      expect(publicRoutes.map((route) => route.path)).toContain(required)
    }
  })

  test("produces per-route titles, descriptions, canonicals and noindex rules", () => {
    expect(getRouteMeta("/")).toMatchObject({ title: "UMBA CODE — Build Anything. Think Beyond Code.", canonicalPath: "/", noindex: false })
    expect(getRouteMeta("/docs/introduction").title).toBe("Introduction — Documentation — UMBA CODE")
    expect(getRouteMeta("/docs/introduction").canonicalPath).toBe("/docs/introduction")
    expect(getRouteMeta("/docs/nope").noindex).toBe(true)
    expect(getRouteMeta("/docs/nope").title).toBe("Page not found — UMBA CODE")
    expect(getRouteMeta("/account").noindex).toBe(true)
    expect(getRouteMeta("/console").title).toBe("Developer Console — Overview — UMBA CODE")
    expect(getRouteMeta("/console").noindex).toBe(true)
    expect(getRouteMeta("/console/usage").noindex).toBe(true)
    expect(getRouteMeta("/console/unknown").noindex).toBe(true)
    expect(getRouteMeta("/pricing").noindex).toBe(false)
    expect(canonicalUrl("/")).toBe("https://code.umbaconsulting.com/")
    expect(canonicalUrl("/download")).toBe("https://code.umbaconsulting.com/download")

    const head = renderHead("/models")
    expect(head).toContain("<title>AI Models Directory — UMBA CODE</title>")
    expect(head).toContain('<link rel="canonical" href="https://code.umbaconsulting.com/models" />')
    expect(head).toContain('<meta name="robots" content="index, follow" />')
    expect(head).toContain('<meta property="og:url" content="https://code.umbaconsulting.com/models" />')
    expect(head).toContain('<meta name="twitter:card" content="summary" />')
    expect(head).toContain('<meta property="og:image" content="https://code.umbaconsulting.com/assets/brand/mark-512.png" />')
    expect(renderHead("/account")).toContain('<meta name="robots" content="noindex, nofollow" />')
  })

  test("builds valid structured data and escapes closing script tags", () => {
    expect(structuredData["@graph"].map((node) => node["@type"])).toEqual(["WebSite", "Organization", "SoftwareApplication"])
    expect(structuredDataScript).not.toContain("</script>")
    const parsed = JSON.parse(structuredDataScript)
    expect(parsed["@graph"][2].license).toBe("https://opensource.org/license/mit")
    expect(renderHead("/").match(/<script type="application\/ld\+json">[\s\S]*?<\/script>/)?.[0]).toBe(
      `<script type="application/ld+json">${structuredDataScript}</script>`,
    )
  })

  test("renders a sitemap of public routes only and robots.txt blanking private pages", () => {
    const sitemap = renderSitemap()
    expect(sitemap).toStartWith('<?xml version="1.0" encoding="UTF-8"?>')
    expect(sitemap.match(/<url>/g)).toHaveLength(publicRoutes.length)
    expect(sitemap).toContain("<loc>https://code.umbaconsulting.com/</loc>")
    expect(sitemap).toContain("<loc>https://code.umbaconsulting.com/docs/introduction</loc>")
    expect(sitemap).not.toContain("<loc>https://code.umbaconsulting.com/account</loc>")
    expect(sitemap).not.toContain("<loc>https://code.umbaconsulting.com/console")
    expect(sitemap).toContain("<loc>https://code.umbaconsulting.com/docs/console</loc>")
    expect(sitemap).not.toContain("/404")
    const robots = renderRobots()
    expect(robots).toContain("Disallow: /account")
    expect(robots).toContain("Disallow: /console")
    expect(robots).toContain("Sitemap: https://code.umbaconsulting.com/sitemap.xml")
  })

  test("site constants and footer sections use real destinations", () => {
    expect(SITE_URL).toBe("https://code.umbaconsulting.com")
    expect(REPO_URL).toBe("https://github.com/ivonexauce/UMBA-CODE-V1")
    expect(RELEASES_URL).toBe("https://github.com/ivonexauce/UMBA-CODE-V1/releases")
    expect(RELEASES_API_URL).toBe("https://api.github.com/repos/ivonexauce/UMBA-CODE-V1/releases?per_page=30")
    expect(COMPANY_URL).toBe("https://umbaconsulting.com")
    expect(footerSections.map((section) => section.title)).toEqual(["Product", "Developers", "Company", "Account", "Legal"])
    expect(primaryNav.map((item) => item.href)).toEqual(["/", "/download", "/docs", "/models", "/developers", "/pricing"])
    const internalHrefs = footerSections.flatMap((section) => section.links.map((link) => link.href)).filter((href) => href.startsWith("/"))
    for (const href of internalHrefs) {
      const path = href.split("#")[0]!
      if (path === "/" || path === "/docs" || path === "/developers" || path === "/download" || path === "/account" || path === "/console") continue
      if (path === "/about") continue
      expect(prerenderPaths.includes(path) || path.startsWith("/docs/") || path.startsWith("/legal/")).toBe(true)
    }
  })
})
