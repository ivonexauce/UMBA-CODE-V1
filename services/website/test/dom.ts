// Test-only DOM harness: real website React components mounted in happy-dom
// against the real `node server.mjs` and a clearly labelled local fixture
// gateway. No component or API module is mocked.

import { domWindow, resetDomEnvironment } from "./dom-env"
import { act, createElement } from "react"
import type { Root } from "react-dom/client"
import { App } from "../src/App"
import { RouterContext, type RouterValue } from "../src/router"
import { startFixtureGateway, type FixtureGateway, type FixtureOptions } from "./fixture-gateway"
import { createCookieClient, startWebsiteServer, type WebsiteServer } from "./helpers"

// Load `react-dom/client` only after `dom-env` has installed the browser
// globals, regardless of how Bun orders static module evaluation.
const { createRoot } = await import("react-dom/client")

export interface DomApp {
  window: typeof domWindow
  navigateCalls: string[]
  clientFetch: typeof fetch
  setFetch: (fetcher: typeof fetch) => void
  mount: (path: string) => Promise<void>
  click: (element: Element) => Promise<void>
  submit: (form: Element | null) => Promise<void>
  setValue: (element: Element | null, value: string) => Promise<void>
  selectValue: (element: Element | null, value: string) => Promise<void>
  flush: (ms?: number) => Promise<void>
  waitFor: (predicate: () => boolean, label?: string, timeoutMs?: number) => Promise<void>
  waitForText: (text: string, timeoutMs?: number) => Promise<void>
  waitForGone: (text: string, timeoutMs?: number) => Promise<void>
  findButton: (text: string, scope?: ParentNode) => HTMLButtonElement
  copiedText: string[]
  close: () => Promise<void>
}

export async function startDomApp(baseUrl: string): Promise<DomApp> {
  resetDomEnvironment(baseUrl)
  const window = domWindow
  const copiedText: string[] = []

  Object.defineProperty(window.navigator, "clipboard", {
    value: {
      writeText: async (text: string) => {
        copiedText.push(text)
      },
    },
    configurable: true,
  })

  const define = (key: string, value: unknown) => {
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true })
  }
  define("fetch", null)

  const cookieClient = createCookieClient(baseUrl)
  define("fetch", cookieClient.fetch)

  let root: Root | null = null
  let container: HTMLElement | null = null
  const navigateCalls: string[] = []

  async function flush(ms = 0): Promise<void> {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, ms))
    })
  }

  async function mount(path: string): Promise<void> {
    if (root) {
      await act(async () => root!.unmount())
      container?.remove()
      root = null
      container = null
    }
    container = document.createElement("div")
    document.body.appendChild(container)
    const activeRoot = createRoot(container)
    root = activeRoot
    navigateCalls.length = 0
    const router: RouterValue = {
      path,
      navigate: (to) => {
        navigateCalls.push(to)
      },
    }
    await act(async () => {
      activeRoot.render(createElement(RouterContext.Provider, { value: router }, createElement(App, { path })))
    })
  }

  async function click(element: Element): Promise<void> {
    await act(async () => {
      ;(element as HTMLElement).click()
    })
  }

  async function submit(form: Element | null): Promise<void> {
    if (!form) throw new Error("Cannot submit: form element was not found")
    await act(async () => {
      form.dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }) as unknown as Event)
    })
  }

  async function setValue(element: Element | null, value: string): Promise<void> {
    if (!element) throw new Error("Cannot set value: element was not found")
    const input = element as HTMLInputElement | HTMLTextAreaElement
    const proto = input.tagName === "TEXTAREA" ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype
    const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set
    if (!setter) throw new Error("Native value setter unavailable")
    await act(async () => {
      setter.call(input, value)
      input.dispatchEvent(new window.Event("input", { bubbles: true }) as unknown as Event)
    })
  }

  async function selectValue(element: Element | null, value: string): Promise<void> {
    if (!element) throw new Error("Cannot select value: element was not found")
    const select = element as HTMLSelectElement
    const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, "value")?.set
    if (!setter) throw new Error("Native select setter unavailable")
    await act(async () => {
      setter.call(select, value)
      select.dispatchEvent(new window.Event("change", { bubbles: true }) as unknown as Event)
    })
  }

  async function waitFor(predicate: () => boolean, label = "condition", timeoutMs = 5000): Promise<void> {
    const started = Date.now()
    while (true) {
      if (predicate()) return
      if (Date.now() - started > timeoutMs) {
        const excerpt = (document.body.textContent ?? "").replace(/\s+/g, " ").slice(0, 700)
        throw new Error(`Timed out waiting for ${label}. Rendered text: ${excerpt}`)
      }
      await flush(15)
    }
  }

  async function waitForText(text: string, timeoutMs = 5000): Promise<void> {
    await waitFor(() => (document.body.textContent ?? "").includes(text), `text ${JSON.stringify(text)}`, timeoutMs)
  }

  async function waitForGone(text: string, timeoutMs = 5000): Promise<void> {
    await waitFor(() => !(document.body.textContent ?? "").includes(text), `text ${JSON.stringify(text)} to disappear`, timeoutMs)
  }

  function findButton(text: string, scope: ParentNode = document): HTMLButtonElement {
    const normalized = (value: string) => value.replace(/\s+/g, " ").trim()
    const matches = Array.from(scope.querySelectorAll("button")).filter((button) => normalized(button.textContent ?? "") === normalized(text))
    if (matches.length === 0) {
      const available = Array.from(scope.querySelectorAll("button"))
        .map((button) => normalized(button.textContent ?? ""))
        .join(" | ")
      throw new Error(`Button ${JSON.stringify(text)} not found. Buttons: ${available}`)
    }
    return matches[0] as unknown as HTMLButtonElement
  }

  function setFetch(fetcher: typeof fetch): void {
    define("fetch", fetcher)
  }

  return {
    window,
    navigateCalls,
    clientFetch: cookieClient.fetch,
    setFetch,
    mount,
    click,
    submit,
    setValue,
    selectValue,
    flush,
    waitFor,
    waitForText,
    waitForGone,
    findButton,
    copiedText,
    close: async () => {
      if (root) {
        await act(async () => root!.unmount())
        root = null
      }
      container?.remove()
      document.body.innerHTML = ""
      window.localStorage.clear()
      window.sessionStorage.clear()
    },
  }
}

export interface BootedApp {
  gateway: FixtureGateway | null
  server: WebsiteServer
  dom: DomApp
  close: () => Promise<void>
}

export async function bootApp(options: { fixture?: FixtureOptions; gateway?: boolean } = {}): Promise<BootedApp> {
  const useGateway = options.gateway !== false
  const gateway = useGateway ? await startFixtureGateway(options.fixture) : null
  const server = await startWebsiteServer(gateway ? { gatewayOrigin: gateway.url } : {})
  const dom = await startDomApp(server.url)
  return {
    gateway,
    server,
    dom,
    close: async () => {
      await dom.close()
      await server.close()
      if (gateway) await gateway.close()
    },
  }
}
