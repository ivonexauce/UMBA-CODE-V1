import { useEffect, useState } from "react"
import { Link } from "../router"
import { Badge, Callout, CodeBlock, PageHero, StatePanel } from "../components/ui"
import { Icon } from "../components/Icon"
import { RELEASES_API_URL, RELEASES_URL, REPO_URL, SITE_UPDATED_LABEL } from "../data/site"
import {
  architectureLabel,
  browserArchitecture,
  browserArchitectureHighEntropy,
  browserOperatingSystem,
  parseGithubReleases,
  primaryAssetsForPlatform,
  releaseForOperatingSystem,
  sortAssetsForDevice,
  verificationAssets,
  type Architecture,
  type OperatingSystem,
  type PlatformFilter,
  type ReleaseAsset,
  type ReleaseInfo,
} from "../lib/releases"
import { formatBytes, formatDateLabel } from "../lib/format"

export async function fetchReleasesFromGithub(fetcher: typeof fetch = fetch, signal?: AbortSignal): Promise<ReleaseInfo[]> {
  const response = await fetcher(RELEASES_API_URL, {
    headers: { accept: "application/vnd.github+json" },
    signal,
  })
  if (!response.ok) {
    const remaining = response.headers.get("x-ratelimit-remaining")
    if (response.status === 403 && remaining === "0") {
      throw new Error("GitHub's public API rate limit was reached for this browser. Wait a few minutes or open GitHub Releases directly.")
    }
    throw new Error(`GitHub Releases returned HTTP ${response.status}.`)
  }
  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    throw new Error("GitHub Releases returned a response that was not JSON.")
  }
  return parseGithubReleases(payload)
}

const platformCards: { os: Exclude<OperatingSystem, "unknown">; label: string; formats: string; note: string }[] = [
  {
    os: "macos",
    label: "macOS",
    formats: "DMG · PKG · archives",
    note: "macOS arm64 and x64 desktop builds passed CI verification. Built in CI — public download not yet available.",
  },
  {
    os: "windows",
    label: "Windows",
    formats: "EXE · MSI · archives",
    note: "Windows x64 desktop build passed CI verification. Built in CI — public download not yet available.",
  },
  {
    os: "linux",
    label: "Linux",
    formats: "AppImage · DEB · RPM · archives",
    note: "Linux x64 and arm64 desktop builds passed CI verification. Built in CI — public download not yet available.",
  },
]

const filterLabels: Record<Exclude<PlatformFilter, "detected">, string> = {
  macos: "macOS",
  windows: "Windows",
  linux: "Linux",
}

function assetKindLabel(asset: ReleaseAsset): string {
  switch (asset.kind) {
    case "installer":
      return "Installer"
    case "archive":
      return "Archive"
    case "checksum":
      return "Checksum"
    case "signature":
      return "Signature"
    default:
      return "File"
  }
}

function platformLabel(platform: ReleaseAsset["platform"]): string {
  if (platform === "any") return "Any"
  if (platform === "macos") return "macOS"
  if (platform === "windows") return "Windows"
  if (platform === "linux") return "Linux"
  return "Unspecified"
}

function AssetTable({ assets }: { assets: ReleaseAsset[] }) {
  if (assets.length === 0) {
    return (
      <p className="empty-inline">
        No matching artifacts are attached to this release. Try another platform filter or check the release on GitHub.
      </p>
    )
  }
  return (
    <div className="table-scroll">
      <table className="data-table asset-table">
        <thead>
          <tr>
            <th scope="col">Artifact</th>
            <th scope="col">Platform</th>
            <th scope="col">Architecture</th>
            <th scope="col">Type</th>
            <th scope="col">Format</th>
            <th scope="col">Size</th>
            <th scope="col">
              <span className="sr-only">Download</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {assets.map((asset) => (
            <tr key={asset.url}>
              <td>
                <span className="asset-name">{asset.name}</span>
                <span className="asset-sub">{assetKindLabel(asset)}</span>
              </td>
              <td>{platformLabel(asset.platform)}</td>
              <td>{asset.architecture === "unspecified" ? "Unspecified" : asset.architecture}</td>
              <td>{assetKindLabel(asset)}</td>
              <td>{asset.format}</td>
              <td>{asset.size > 0 ? formatBytes(asset.size) : "Unavailable"}</td>
              <td className="asset-action">
                <a className="btn btn-sm btn-primary" href={asset.url} rel="noopener noreferrer">
                  Download <Icon name="download" size={14} />
                </a>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function ReleaseDetails({ release, initialOs, initialArch }: { release: ReleaseInfo; initialOs: OperatingSystem; initialArch: Architecture }) {
  const [filter, setFilter] = useState<PlatformFilter>("detected")
  const effectiveOs: OperatingSystem | "all" = filter === "detected" ? (initialOs === "unknown" ? "all" : initialOs) : filter
  const visible = sortAssetsForDevice(
    releaseForOperatingSystem(release, effectiveOs),
    effectiveOs === "all" ? "unknown" : effectiveOs,
    filter === "detected" ? initialArch : "unknown",
  )
  const verification = verificationAssets(release)
  const published = release.publishedAt ? formatDateLabel(release.publishedAt) : "Date not published"

  return (
    <div className="release-details">
      <div className="release-head">
        <div>
          <div className="release-title-row">
            <h2>{release.name}</h2>
            <span className="tag-chip">{release.tag}</span>
            {release.prerelease ? <Badge tone="gold">Pre-release</Badge> : <Badge tone="green">Release</Badge>}
          </div>
          <p className="release-meta">
            Published {published} · {release.assets.length} attached {release.assets.length === 1 ? "file" : "files"}
          </p>
        </div>
        <a className="btn btn-sm btn-secondary" href={release.url || RELEASES_URL} target="_blank" rel="noopener noreferrer">
          View on GitHub <Icon name="external" size={14} />
        </a>
      </div>

      <div className="filter-row" role="group" aria-label="Filter artifacts by operating system">
        <button type="button" className={`filter-chip${filter === "detected" ? " is-active" : ""}`} aria-pressed={filter === "detected"} onClick={() => setFilter("detected")}>
          Auto{initialOs === "unknown" ? "" : ` (${initialOs === "macos" ? "macOS" : initialOs === "windows" ? "Windows" : "Linux"})`}
        </button>
        {(["macos", "windows", "linux"] as const).map((os) => (
          <button key={os} type="button" className={`filter-chip${filter === os ? " is-active" : ""}`} aria-pressed={filter === os} onClick={() => setFilter(os)}>
            {filterLabels[os]}
          </button>
        ))}
      </div>
      {filter === "detected" && initialOs === "unknown" ? (
        <p className="small-note">We could not detect your operating system, so all artifacts are shown. Choose a platform above to narrow the list.</p>
      ) : null}
      {filter === "detected" && initialOs !== "unknown" ? (
        <p className="small-note">
          Detected device: {initialOs === "macos" ? "macOS" : initialOs === "windows" ? "Windows" : "Linux"}
          {initialArch !== "unknown" ? ` · ${architectureLabel(initialArch)}` : " · architecture not exposed by this browser"}. Matching artifacts are
          listed first; other architectures remain visible so you can choose the correct download.
        </p>
      ) : null}

      <AssetTable assets={visible} />

      <div className="release-grid">
        <section className="panel">
          <h3>
            <Icon name="download" size={18} /> Installation notes
          </h3>
          <ul className="check-list">
            <li>
              <Icon name="check" size={15} /> Download only the artifact for your operating system and architecture.
            </li>
            <li>
              <Icon name="check" size={15} /> Compare the file with the published checksum before opening it.
            </li>
            <li>
              <Icon name="check" size={15} /> Verify the signature if a signature asset is published with the release.
            </li>
            <li>
              <Icon name="alert" size={15} /> Auto-updates stay disabled until a UMBA-owned signed update feed and keys exist.
            </li>
          </ul>
        </section>

        <section className="panel">
          <h3>
            <Icon name="shield" size={18} /> Checksums &amp; signatures
          </h3>
          {verification.checksums.length === 0 && verification.signatures.length === 0 ? (
            <p className="empty-inline">No checksum or signature files are published with this release in the GitHub assets list.</p>
          ) : (
            <>
              {verification.checksums.length > 0 ? (
                <ul className="asset-mini-list">
                  {verification.checksums.map((asset) => (
                    <li key={asset.url}>
                      <a href={asset.url} rel="noopener noreferrer" target="_blank">
                        {asset.name} <Icon name="external" size={13} />
                      </a>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="empty-inline">No checksum asset is attached to this release.</p>
              )}
              {verification.signatures.length > 0 ? (
                <ul className="asset-mini-list">
                  {verification.signatures.map((asset) => (
                    <li key={asset.url}>
                      <a href={asset.url} rel="noopener noreferrer" target="_blank">
                        {asset.name} <Icon name="external" size={13} />
                      </a>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="empty-inline">No signature asset is attached to this release.</p>
              )}
              <p className="small-note">
                Verify against the key or instructions published by the maintainers alongside the release. This website does not bundle a signing key.
              </p>
            </>
          )}
        </section>
      </div>

      {release.notes.trim() ? (
        <section className="panel release-notes">
          <h3>Release notes</h3>
          <div className="release-notes-body">{release.notes}</div>
        </section>
      ) : (
        <p className="small-note">This release has no notes in the GitHub release body.</p>
      )}
    </div>
  )
}

export function DownloadPage() {
  const [detectedOs, setDetectedOs] = useState<OperatingSystem>("unknown")
  const [detectedArch, setDetectedArch] = useState<Architecture>("unknown")
  const [releases, setReleases] = useState<ReleaseInfo[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [selectedTag, setSelectedTag] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    setDetectedOs(browserOperatingSystem())
    setDetectedArch(browserArchitecture())
    let cancelled = false
    void browserArchitectureHighEntropy().then((architecture) => {
      if (!cancelled) setDetectedArch(architecture)
    })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    setReleases(null)
    setError(null)
    fetchReleasesFromGithub(fetch, controller.signal)
      .then((list) => {
        if (controller.signal.aborted) return
        setReleases(list)
        setSelectedTag((current) => (current && list.some((release) => release.tag === current) ? current : (list[0]?.tag ?? null)))
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return
        setReleases(null)
        setError(reason instanceof Error ? reason.message : "GitHub Releases could not be loaded.")
      })
    return () => controller.abort()
  }, [reloadKey])

  const selected = releases?.find((release) => release.tag === selectedTag) ?? releases?.[0] ?? null

  return (
    <>
      <PageHero
        eyebrow="Download Centre"
        title="Download UMBA CODE"
        lead="GitHub Releases is the single source of truth for public installers and archives. This page reads the public list live from GitHub — nothing is mirrored here and no placeholder download exists."
      >
        <a className="btn btn-primary" href={RELEASES_URL} target="_blank" rel="noopener noreferrer">
          View all releases on GitHub <Icon name="external" size={16} />
        </a>
        <Link className="btn btn-secondary" to="/docs/getting-started">
          Build from source instead
        </Link>
      </PageHero>

      <section className="section section-tight">
        <div className="container">
          <Callout tone="important" title="Release status: no public installers are published yet">
            <p>
              When this page was built ({SITE_UPDATED_LABEL}), the repository had <strong>zero releases and zero tags</strong>. The live panel below
              checks GitHub in your browser. Until maintainers publish signed artifacts to GitHub Releases, there is nothing to install and the
              platform cards show <Badge tone="neutral">Coming soon</Badge>. CI build artifacts are not public downloads. Do not install UMBA CODE
              from unofficial mirrors.
            </p>
          </Callout>

          <div className="platform-grid">
            {platformCards.map((platform) => {
              const inRelease = selected ? primaryAssetsForPlatform(selected, platform.os) : []
              const status = releases === null ? (error ? "Unavailable" : "Checking…") : inRelease.length > 0 ? `${inRelease.length} ${inRelease.length === 1 ? "artifact" : "artifacts"}` : "Coming soon"
              return (
                <article className="platform-card" key={platform.os}>
                  <div className="platform-card-head">
                    <h2>{platform.label}</h2>
                    <Badge tone={inRelease.length > 0 ? "green" : "neutral"}>{status}</Badge>
                  </div>
                  <p className="platform-formats">{platform.formats}</p>
                  <p>{platform.note}</p>
                  {detectedOs === platform.os ? (
                    <p className="detected-note">
                      Detected as your current operating system
                      {detectedArch !== "unknown" ? ` (${architectureLabel(detectedArch)})` : ""}.
                    </p>
                  ) : null}
                </article>
              )
            })}
          </div>

          <div className="panel download-live-panel" aria-live="polite">
            <div className="panel-head-row">
              <div>
                <h2>Live releases from GitHub</h2>
                <p className="small-note">
                  Source: <code className="inline-code">api.github.com/repos/ivonexauce/UMBA-CODE-V1/releases</code>. Requests go directly from your
                  browser to GitHub's public API.
                </p>
              </div>
              <button type="button" className="btn btn-sm btn-secondary" onClick={() => setReloadKey((key) => key + 1)}>
                <Icon name="refresh" size={14} /> Refresh
              </button>
            </div>

            {error ? (
              <StatePanel
                tone="warning"
                icon="alert"
                title="GitHub Releases could not be loaded"
                actions={
                  <>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setReloadKey((key) => key + 1)}>
                      Try again
                    </button>
                    <a className="btn btn-primary btn-sm" href={RELEASES_URL} target="_blank" rel="noopener noreferrer">
                      Open GitHub Releases <Icon name="external" size={14} />
                    </a>
                  </>
                }
              >
                <p>{error}</p>
                <p>We will not guess whether releases exist. Open GitHub Releases directly to confirm the current list.</p>
              </StatePanel>
            ) : releases === null ? (
              <StatePanel tone="neutral" icon="refresh" title="Checking GitHub Releases…">
                <p>Fetching the live release list from GitHub. If the request fails, an explicit error and direct GitHub link will appear here.</p>
              </StatePanel>
            ) : releases.length === 0 ? (
              <StatePanel
                tone="neutral"
                icon="info"
                title="No public releases yet"
                actions={
                  <>
                    <a className="btn btn-secondary btn-sm" href={RELEASES_URL} target="_blank" rel="noopener noreferrer">
                      View all releases on GitHub <Icon name="external" size={14} />
                    </a>
                    <a className="btn btn-primary btn-sm" href={REPO_URL} target="_blank" rel="noopener noreferrer">
                      Browse repository <Icon name="external" size={14} />
                    </a>
                  </>
                }
              >
                <p>
                  GitHub returned an empty release list for <code className="inline-code">ivonexauce/UMBA-CODE-V1</code>. No platform has a published
                  artifact, checksum or signature file yet. Platforms below remain marked <strong>Coming soon</strong>.
                </p>
                <p>
                  In the meantime you can <Link to="/docs/getting-started">run the workspace from source</Link> or read the{" "}
                  <Link to="/docs/limitations">known limitations</Link>.
                </p>
              </StatePanel>
            ) : (
              <>
                <div className="release-selector-row">
                  <label htmlFor="release-select">Release</label>
                  <select
                    id="release-select"
                    className="input select-input"
                    value={selected?.tag ?? ""}
                    onChange={(event) => setSelectedTag(event.target.value)}
                  >
                    {releases.map((release) => (
                      <option key={release.tag} value={release.tag}>
                        {release.name} ({release.tag}){release.prerelease ? " — pre-release" : ""}
                      </option>
                    ))}
                  </select>
                </div>
                {selected ? <ReleaseDetails key={selected.tag} release={selected} initialOs={detectedOs} initialArch={detectedArch} /> : null}
              </>
            )}
          </div>
        </div>
      </section>

      <section className="section section-alt" id="browser-extension">
        <div className="container">
          <div className="split split-center">
            <div>
              <p className="eyebrow">Browser extension &amp; Browser Bridge</p>
              <h2>Not available in this branch</h2>
              <p className="lead">
                There is no Chrome extension package and no Browser Bridge protocol here, and none is published on the Chrome Web Store by this project.
                The Download Centre marks it unavailable rather than offering a placeholder.
              </p>
              <Link className="btn btn-secondary" to="/docs/browser-extension">
                Read extension status <Icon name="arrow-right" size={16} />
              </Link>
            </div>
            <aside className="unavailable-card">
              <div className="unavailable-head">
                <span className="feature-icon">
                  <Icon name="globe" size={22} />
                </span>
                <Badge tone="neutral">Coming soon — not yet available</Badge>
              </div>
              <h3>UMBA CODE Browser Extension</h3>
              <p>
                The desktop app retains OpenCode Desktop's built-in in-app browser tooling. That is part of the desktop app, not a browser extension.
              </p>
            </aside>
          </div>
        </div>
      </section>

      <section className="section" id="requirements">
        <div className="container">
          <div className="section-heading">
            <p className="eyebrow">Requirements</p>
            <h2>What you need before installing or building</h2>
            <p className="section-lead">
              These requirements are taken from repository verification results. They describe the current V1 development preview, not a published
              installer.
            </p>
          </div>
          <div className="requirements-grid">
            <article className="info-card">
              <h3>Installed desktop app</h3>
              <ul className="check-list">
                <li>
                  <Icon name="alert" size={15} /> No public installers are published yet for any operating system.
                </li>
                <li>
                  <Icon name="check" size={15} /> CI builds passed for macOS arm64/x64, Windows x64 and Linux x64/arm64.
                </li>
                <li>
                  <Icon name="alert" size={15} /> Desktop runtime and offscreen rendering were exercised on macOS arm64 only; Windows and Linux
                  desktop UIs were not interactively tested.
                </li>
                <li>
                  <Icon name="alert" size={15} /> OS keychain dialogs and interactive browser-handoff clicks were not exercised end-to-end.
                </li>
              </ul>
            </article>
            <article className="info-card">
              <h3>Build from source</h3>
              <ul className="check-list">
                <li>
                  <Icon name="check" size={15} /> Bun 1.4.x (the repository pins <code className="inline-code">bun@1.4.4</code>)
                </li>
                <li>
                  <Icon name="check" size={15} /> Rust toolchain for the native Rune desktop app (CI builds passed; local runtime verification on macOS
                  arm64)
                </li>
                <li>
                  <Icon name="check" size={15} /> Docker Compose for the self-hosted gateway stack
                </li>
                <li>
                  <Icon name="check" size={15} /> Node.js 20.19+ if you build this website locally
                </li>
              </ul>
            </article>
          </div>
          <CodeBlock
            language="bash"
            label="Run the workspace from source"
            code={"git clone https://github.com/ivonexauce/UMBA-CODE-V1.git\ncd UMBA-CODE-V1\nbun install\nbun run dev"}
          />
          <p className="small-note">
            Full source instructions: <Link to="/docs/getting-started">Getting started</Link>. Deployment profiles and production blockers:{" "}
            <Link to="/docs/deployment">Deployment</Link>.
          </p>
        </div>
      </section>
    </>
  )
}
