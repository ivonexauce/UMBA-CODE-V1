export type OperatingSystem = "macos" | "windows" | "linux" | "unknown"
export type PlatformFilter = "detected" | "macos" | "windows" | "linux"
export type Architecture = "arm64" | "x64" | "x86" | "arm" | "unknown"

export interface ReleaseAsset {
  name: string
  url: string
  size: number
  contentType: string
  downloadCount: number
  platform: OperatingSystem | "any"
  architecture: string
  format: string
  kind: "installer" | "archive" | "checksum" | "signature" | "other"
}

export interface ReleaseInfo {
  tag: string
  name: string
  url: string
  publishedAt: string
  prerelease: boolean
  draft: boolean
  notes: string
  assets: ReleaseAsset[]
}

export interface GithubReleasePayload {
  tag_name?: unknown
  name?: unknown
  html_url?: unknown
  published_at?: unknown
  created_at?: unknown
  prerelease?: unknown
  draft?: unknown
  body?: unknown
  assets?: unknown
}

const ARCH_PATTERNS: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /(?:^|[-_.])(arm64|aarch64)(?:[-_.]|$)/i, label: "arm64" },
  { pattern: /(?:^|[-_.])(universal)(?:[-_.]|$)/i, label: "universal" },
  { pattern: /(?:^|[-_.])(x64|x86_64|amd64)(?:[-_.]|$)/i, label: "x64" },
  { pattern: /(?:^|[-_.])(x86|i386|ia32)(?:[-_.]|$)/i, label: "x86" },
  { pattern: /(?:^|[-_.])(armv7|armhf)(?:[-_.]|$)/i, label: "arm" },
]

const CHECKSUM_PATTERN = /(?:^|[-_.])(?:sha256sums?|sha256|checksums?|shasums?)(?:[-_.]|$)|\.(?:sha256|sha256sum|checksums?|sha512)$/i
const SIGNATURE_PATTERN = /\.(?:sig|asc|minisig|pem)$/i

export function detectOperatingSystem(input: {
  platform?: string
  userAgent?: string
  userAgentDataPlatform?: string
}): OperatingSystem {
  const platform = (input.userAgentDataPlatform ?? input.platform ?? "").toLowerCase()
  const ua = (input.userAgent ?? "").toLowerCase()
  if (platform.includes("mac") || /mac os x|macintosh/.test(ua)) return "macos"
  if (platform.includes("win") || /windows nt|win64|wow64/.test(ua)) return "windows"
  if (platform.includes("linux") || /linux|x11|cros/.test(ua)) return "linux"
  return "unknown"
}

export function browserOperatingSystem(): OperatingSystem {
  if (typeof navigator === "undefined") return "unknown"
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } }
  return detectOperatingSystem({
    platform: nav.platform,
    userAgent: nav.userAgent,
    userAgentDataPlatform: nav.userAgentData?.platform,
  })
}

export function normalizeArchitecture(raw?: string): Architecture {
  const value = (raw ?? "").trim().toLowerCase()
  if (value === "arm64" || value === "aarch64" || value === "armv8") return "arm64"
  if (value === "x64" || value === "x86_64" || value === "amd64") return "x64"
  if (value === "x86" || value === "i386" || value === "i686") return "x86"
  if (value === "arm" || value === "armv7" || value === "armhf") return "arm"
  return "unknown"
}

export function detectArchitecture(input: { architecture?: string; userAgent?: string; platform?: string }): Architecture {
  const explicit = normalizeArchitecture(input.architecture)
  if (explicit !== "unknown") return explicit
  const ua = (input.userAgent ?? "").toLowerCase()
  if (/\b(?:aarch64|arm64|armv8)\b/.test(ua)) return "arm64"
  if (/\b(?:x86_64|amd64|win64|x64)\b/.test(ua)) return "x64"
  if (/\b(?:i686|i386|x86)\b/.test(ua)) return "x86"
  if (/\b(?:armv7|armhf)\b/.test(ua)) return "arm"
  return "unknown"
}

export function browserArchitecture(): Architecture {
  if (typeof navigator === "undefined") return "unknown"
  const nav = navigator as Navigator & { userAgentData?: { architecture?: string } }
  return detectArchitecture({
    architecture: nav.userAgentData?.architecture,
    userAgent: nav.userAgent,
    platform: nav.platform,
  })
}

/** Prefer User-Agent Client Hints high-entropy architecture when the browser exposes it. */
export async function browserArchitectureHighEntropy(): Promise<Architecture> {
  const fallback = browserArchitecture()
  if (typeof navigator === "undefined") return fallback
  const nav = navigator as Navigator & {
    userAgentData?: {
      getHighEntropyValues?: (hints: string[]) => Promise<{ architecture?: string; bitness?: string }>
    }
  }
  if (typeof nav.userAgentData?.getHighEntropyValues !== "function") return fallback
  try {
    const values = await nav.userAgentData.getHighEntropyValues(["architecture", "bitness"])
    if (values.bitness === "64" && values.architecture === "arm") return "arm64"
    if (values.bitness === "64" && values.architecture === "x86") return "x64"
    const detected = normalizeArchitecture(values.architecture)
    return detected !== "unknown" ? detected : fallback
  } catch {
    return fallback
  }
}

export function architectureLabel(architecture: Architecture): string {
  switch (architecture) {
    case "arm64":
      return "arm64"
    case "x64":
      return "x64"
    case "x86":
      return "x86"
    case "arm":
      return "arm"
    default:
      return "architecture unknown"
  }
}

/** Put assets matching the detected OS/architecture first without hiding other platforms. */
export function sortAssetsForDevice(assets: ReleaseAsset[], os: OperatingSystem, architecture: Architecture): ReleaseAsset[] {
  if (os === "unknown" && architecture === "unknown") return assets
  const rank = (asset: ReleaseAsset): number => {
    const osMatch = os === "unknown" || asset.platform === os || asset.platform === "any"
    const archMatch = architecture === "unknown" || asset.architecture === architecture
    if (osMatch && archMatch && asset.architecture !== "unspecified") return 0
    if (osMatch && archMatch) return 1
    if (osMatch) return 2
    return 3
  }
  return assets
    .map((asset, index) => ({ asset, index, rank: rank(asset) }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((item) => item.asset)
}

export function osLabel(os: OperatingSystem | PlatformFilter): string {
  switch (os) {
    case "macos":
      return "macOS"
    case "windows":
      return "Windows"
    case "linux":
      return "Linux"
    case "detected":
      return "Detected OS"
    default:
      return "Unknown OS"
  }
}

export function assetFormat(name: string): string {
  const lower = name.toLowerCase()
  const compound: Array<[string, string]> = [
    [".tar.gz", "tar.gz"],
    [".tar.xz", "tar.xz"],
    [".tar.bz2", "tar.bz2"],
    [".appimage", "AppImage"],
    [".dmg", "DMG"],
    [".pkg", "PKG"],
    [".msi", "MSI"],
    [".exe", "EXE"],
    [".deb", "DEB"],
    [".rpm", "RPM"],
    [".apk", "APK"],
    [".zip", "ZIP"],
    [".sig", "Signature"],
    [".asc", "Signature"],
    [".sha256", "SHA-256"],
    [".sha512", "SHA-512"],
    [".pem", "Public key"],
    [".json", "JSON"],
    [".txt", "Text"],
  ]
  for (const [suffix, label] of compound) {
    if (lower.endsWith(suffix)) return label
  }
  const match = /\.([a-z0-9]{1,6})$/i.exec(name)
  return match ? match[1]!.toUpperCase() : "File"
}

export function assetPlatform(name: string): OperatingSystem | "any" {
  const lower = name.toLowerCase()
  if (CHECKSUM_PATTERN.test(name) || SIGNATURE_PATTERN.test(name) || /\.(?:json|txt|pem)$/i.test(name)) return "any"
  if (/(?:^|[-_.])(macos|mac|darwin|osx|apple)(?:[-_.]|$)/i.test(lower) || /\.(?:dmg|pkg)$/i.test(lower)) return "macos"
  if (/(?:^|[-_.])(windows|win|win32|win64)(?:[-_.]|$)/i.test(lower) || /\.(?:msi|exe)$/i.test(lower)) return "windows"
  if (
    /(?:^|[-_.])(linux|ubuntu|debian|fedora|appimage)(?:[-_.]|$)/i.test(lower) ||
    /\.(?:deb|rpm|appimage)$/i.test(lower)
  ) {
    return "linux"
  }
  return "any"
}

export function assetArchitecture(name: string): string {
  for (const { pattern, label } of ARCH_PATTERNS) {
    if (pattern.test(name)) return label
  }
  return "unspecified"
}

export function assetKind(name: string): ReleaseAsset["kind"] {
  if (CHECKSUM_PATTERN.test(name)) return "checksum"
  if (SIGNATURE_PATTERN.test(name)) return "signature"
  if (/\.(?:dmg|pkg|msi|exe|deb|rpm|appimage)$/i.test(name)) return "installer"
  if (/\.(?:zip|tar\.gz|tar\.xz|tar\.bz2|tgz)$/i.test(name)) return "archive"
  return "other"
}

export function parseReleaseAsset(raw: unknown): ReleaseAsset | null {
  if (typeof raw !== "object" || raw === null) return null
  const item = raw as Record<string, unknown>
  if (typeof item.name !== "string" || typeof item.browser_download_url !== "string") return null
  const name = item.name
  const size = typeof item.size === "number" && Number.isFinite(item.size) ? item.size : 0
  return {
    name,
    url: item.browser_download_url,
    size,
    contentType: typeof item.content_type === "string" ? item.content_type : "application/octet-stream",
    downloadCount: typeof item.download_count === "number" ? item.download_count : 0,
    platform: assetPlatform(name),
    architecture: assetArchitecture(name),
    format: assetFormat(name),
    kind: assetKind(name),
  }
}

export function parseGithubRelease(raw: unknown): ReleaseInfo | null {
  if (typeof raw !== "object" || raw === null) return null
  const item = raw as GithubReleasePayload
  if (typeof item.tag_name !== "string" || item.tag_name.trim() === "") return null
  const tag = item.tag_name.trim()
  const assets = Array.isArray(item.assets)
    ? item.assets.map(parseReleaseAsset).filter((asset): asset is ReleaseAsset => asset !== null)
    : []
  const published =
    typeof item.published_at === "string" && item.published_at
      ? item.published_at
      : typeof item.created_at === "string"
        ? item.created_at
        : ""
  return {
    tag,
    name: typeof item.name === "string" && item.name.trim() ? item.name.trim() : tag,
    url: typeof item.html_url === "string" ? item.html_url : "",
    publishedAt: published,
    prerelease: item.prerelease === true,
    draft: item.draft === true,
    notes: typeof item.body === "string" ? item.body : "",
    assets,
  }
}

export function parseGithubReleases(payload: unknown): ReleaseInfo[] {
  if (!Array.isArray(payload)) return []
  return payload
    .map(parseGithubRelease)
    .filter((release): release is ReleaseInfo => release !== null && !release.draft)
    .sort((a, b) => Date.parse(b.publishedAt || "0") - Date.parse(a.publishedAt || "0"))
}

export function releaseForOperatingSystem(release: ReleaseInfo, os: OperatingSystem | "all"): ReleaseAsset[] {
  return release.assets.filter((asset) => {
    if (asset.kind === "checksum" || asset.kind === "signature") return true
    if (os === "all" || os === "unknown") return true
    return asset.platform === os || asset.platform === "any"
  })
}

export function primaryAssetsForPlatform(release: ReleaseInfo, os: OperatingSystem): ReleaseAsset[] {
  if (os === "unknown") return []
  return release.assets.filter(
    (asset) => (asset.kind === "installer" || asset.kind === "archive") && (asset.platform === os || asset.platform === "any"),
  )
}

export function verificationAssets(release: ReleaseInfo): { checksums: ReleaseAsset[]; signatures: ReleaseAsset[] } {
  return {
    checksums: release.assets.filter((asset) => asset.kind === "checksum"),
    signatures: release.assets.filter((asset) => asset.kind === "signature"),
  }
}
