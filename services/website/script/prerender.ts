import { createHash } from "node:crypto"
import { access, mkdir, readFile, writeFile } from "node:fs/promises"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { prerenderPaths, renderHead, renderRobots, renderSitemap, structuredDataScript } from "../src/lib/seo"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const dist = join(root, "dist")
const ssrDir = join(root, ".ssr")

async function findSsrEntry(): Promise<string> {
  for (const name of ["entry-server.js", "entry-server.mjs"]) {
    const candidate = join(ssrDir, name)
    try {
      await access(candidate)
      return candidate
    } catch {
      // Try the next filename.
    }
  }
  throw new Error(`SSR bundle not found in ${ssrDir}. Run "bun run build" so the SSR build runs before prerendering.`)
}

const ssrEntry = await findSsrEntry()
const serverModule: { render?: (path: string) => string } = await import(pathToFileURL(ssrEntry).href)
if (typeof serverModule.render !== "function") {
  throw new Error(`SSR entry ${ssrEntry} does not export render(path).`)
}
const render = serverModule.render

const template = await readFile(join(dist, "index.html"), "utf8")
if (!template.includes('<div id="root"></div>')) {
  throw new Error("dist/index.html does not contain the expected empty #root element.")
}
if (!template.includes("<!--app-head-->") && !template.includes("</head>")) {
  throw new Error("dist/index.html has no place to inject per-route head tags.")
}

function inject(html: string, path: string): string {
  const head = renderHead(path)
  const withHead = html.includes("<!--app-head-->")
    ? html.replace("<!--app-head-->", head)
    : html.replace("</head>", `${head}\n  </head>`)
  if (!withHead.includes(`<title>`)) {
    throw new Error(`Head metadata was not injected for ${path}.`)
  }
  return withHead.replace('<div id="root"></div>', `<div id="root">${render(path)}</div>`)
}

const writtenRoutes: string[] = []
for (const path of prerenderPaths) {
  if (path === "/404") continue
  const output = path === "/" ? join(dist, "index.html") : join(dist, ...path.slice(1).split("/"), "index.html")
  await mkdir(dirname(output), { recursive: true })
  await writeFile(output, inject(template, path), "utf8")
  writtenRoutes.push(path)
}

await writeFile(join(dist, "404.html"), inject(template, "/404"), "utf8")
await writeFile(join(dist, "sitemap.xml"), renderSitemap(), "utf8")
await writeFile(join(dist, "robots.txt"), renderRobots(), "utf8")

const scriptHash = `sha256-${createHash("sha256").update(structuredDataScript, "utf8").digest("base64")}`
const csp = [
  "default-src 'self'",
  `script-src 'self' '${scriptHash}'`,
  "style-src 'self'",
  "img-src 'self' data:",
  "connect-src 'self' https://api.github.com",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ")

await writeFile(join(dist, "csp-hashes.json"), `${JSON.stringify({ csp, scriptHashes: [scriptHash] }, null, 2)}\n`, "utf8")

const htaccessTemplate = await readFile(join(root, "hosting", "htaccess.template"), "utf8")
if (!htaccessTemplate.includes("__CSP__")) {
  throw new Error("hosting/htaccess.template is missing the __CSP__ placeholder.")
}
await writeFile(join(dist, ".htaccess"), htaccessTemplate.replaceAll("__CSP__", csp), "utf8")

console.log(`[prerender] wrote ${writtenRoutes.length} routes + 404.html, sitemap.xml, robots.txt, csp-hashes.json and .htaccess`)
console.log(`[prerender] CSP script hash: ${scriptHash}`)
