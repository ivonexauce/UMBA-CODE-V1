import { describe, expect, test } from "bun:test"
import { join } from "node:path"

const consoleDir = join(import.meta.dir, "..", "console")

describe("UMBA Console static assets", () => {
  test("index.html loads only self-hosted scripts and styles", async () => {
    const html = await Bun.file(join(consoleDir, "index.html")).text()
    expect(html).toContain("<title>UMBA CODE Console</title>")
    expect(html).toContain('src="/assets/app.js"')
    expect(html).toContain('href="/assets/styles.css"')
    expect(html).not.toMatch(/<script(?![^>]*\bsrc=)/i)
    expect(html).not.toMatch(/\son[a-z]+=/i)
    expect(html).not.toContain("http://")
    expect(html).not.toContain("https://")
  })

  test("app.js avoids HTML injection sinks and inline event handlers", async () => {
    const source = await Bun.file(join(consoleDir, "app.js")).text()
    const js = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "")
    expect(js).not.toContain("innerHTML")
    expect(js).not.toContain("outerHTML")
    expect(js).not.toContain("insertAdjacentHTML")
    expect(js).not.toContain("document.write")
    expect(js).not.toContain("eval(")
    expect(js).not.toMatch(/new Function\b/)
    // Event handlers are passed as props to h() and attached with
    // addEventListener; quoted on* keys or setAttribute("on*") would indicate
    // inline HTML handler attributes.
    expect(js).not.toMatch(/["'`]on(?:click|load|error|mouseover|focus|blur)["'`]\s*:/i)
    expect(js).not.toMatch(/setAttribute\(\s*["'`]on/i)
    expect(js).toContain("addEventListener")
  })

  test("console ships the UMBA logo assets and manifest", async () => {
    for (const file of [
      "assets/mark.svg",
      "assets/favicon.svg",
      "assets/mark-512.png",
      "assets/apple-touch-icon.png",
      "assets/manifest.webmanifest",
    ]) {
      const asset = Bun.file(join(consoleDir, file))
      expect(await asset.exists()).toBe(true)
      expect(asset.size).toBeGreaterThan(0)
    }
    const manifest = await Bun.file(join(consoleDir, "assets", "manifest.webmanifest")).json()
    expect(manifest.name).toContain("UMBA CODE")
  })
})
