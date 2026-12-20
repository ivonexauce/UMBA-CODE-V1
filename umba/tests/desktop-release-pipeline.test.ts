import { describe, expect, test } from "bun:test"
import path from "node:path"

const ROOT = path.resolve(import.meta.dir, "../..")
const read = (relative: string) => Bun.file(path.join(ROOT, relative)).text()

describe("Phase 4: desktop installer pipeline", () => {
  test("macOS installer script verifies, packages DMG + ZIP, and emits SHA-256", async () => {
    const script = await read("packages/desktop/apps/desktop/scripts/package-macos.sh")
    expect(script).toContain("codesign --verify --deep --strict")
    expect(script).toContain("hdiutil create")
    expect(script).toContain("-format UDZO")
    expect(script).toContain("ditto -c -k")
    expect(script).toContain("shasum -a 256")
    expect(script).toContain("Applications")
  })

  test("release workflow builds macOS, Linux and Windows installers with least privilege", async () => {
    const workflow = await read(".github/workflows/deploy-release.yml")
    for (const job of ["build-macos:", "build-linux:", "build-windows:", "checksums:", "publish:"]) {
      expect(workflow).toContain(job)
    }
    expect(workflow).toContain("apps/desktop/scripts/package-macos.sh")
    expect(workflow).toContain("apps/desktop/scripts/package-linux.sh")
    expect(workflow).toContain("apps/installer/scripts/package.ps1")
    expect(workflow).toContain("environment:")
    expect(workflow).toContain("name: release")
    expect(workflow).toContain("UMBA_UPDATE_SIGNING_KEY")
    expect(workflow).toContain("draft: true")
    expect(workflow).toContain("publish_unsigned")
    expect(workflow).toMatch(/permissions:\s*\n\s*contents: read/)
    expect(workflow).not.toContain("contents: write\n      pull-requests")
  })

  test("release manifest template substitutes into valid signed-manifest input", async () => {
    const template = await read("deploy/updater/release-manifest.template.json")
    const filled = template
      .replace('"{{VERSION}}"', JSON.stringify("1.0.0"))
      .replace('"{{CHANNEL}}"', JSON.stringify("stable"))
      .replace('"{{PLATFORM}}"', JSON.stringify("macos-arm64"))
      .replace('"{{ARTIFACT_NAME}}"', JSON.stringify("UMBA-CODE-1.0.0-macos-arm64.dmg"))
      .replace('"{{ARTIFACT_SHA256}}"', JSON.stringify("a".repeat(64)))
      .replace('"{{MIN_VERSION}}"', JSON.stringify("1.0.0"))
      .replace('"{{PUBLISHED_AT}}"', JSON.stringify("2026-01-01T00:00:00Z"))
      .replace("{{ARTIFACT_SIZE}}", "12345")
      .replace("{{MANDATORY}}", "false")
    const parsed = JSON.parse(filled) as Record<string, unknown>
    expect(parsed.version).toBe("1.0.0")
    expect(parsed.artifact_size).toBe(12345)
    expect(parsed.signature).toBe("")
    expect(filled).not.toContain("{{")
  })
})
