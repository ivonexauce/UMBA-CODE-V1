// Installs a happy-dom browser environment before `react-dom` is evaluated.
// React checks `typeof window` and `'oninput' in document` at module load time;
// setting globals afterwards would silently enable React's legacy input-event
// polyfill, where controlled inputs never emit `onChange` in happy-dom.
import { Window } from "happy-dom"

export const domWindow = new Window({ url: "http://127.0.0.1/" })

const GLOBAL_KEYS = [
  "document",
  "navigator",
  "location",
  "history",
  "localStorage",
  "sessionStorage",
  "HTMLElement",
  "HTMLDivElement",
  "HTMLSpanElement",
  "HTMLInputElement",
  "HTMLTextAreaElement",
  "HTMLButtonElement",
  "HTMLFormElement",
  "HTMLAnchorElement",
  "HTMLSelectElement",
  "HTMLOptionElement",
  "HTMLImageElement",
  "HTMLTableElement",
  "Element",
  "Node",
  "Text",
  "DocumentFragment",
  "SVGElement",
  "Event",
  "MouseEvent",
  "KeyboardEvent",
  "FocusEvent",
  "InputEvent",
  "SubmitEvent",
  "CustomEvent",
  "MutationObserver",
  "DOMException",
  "getComputedStyle",
] as const

function defineGlobal(key: string, value: unknown): void {
  Object.defineProperty(globalThis, key, { value, configurable: true, writable: true })
}

defineGlobal("window", domWindow)
for (const key of GLOBAL_KEYS) {
  const value =
    key === "getComputedStyle"
      ? domWindow.getComputedStyle.bind(domWindow)
      : (domWindow as unknown as Record<string, unknown>)[key]
  defineGlobal(key, value)
}
// Bun exposes a read-only navigator; happydom's navigator must be active for
// clipboard and platform calls made inside components and the API client.
defineGlobal("navigator", domWindow.navigator)
defineGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
  return domWindow.setTimeout(() => callback(Date.now()), 16) as unknown as number
})
defineGlobal("cancelAnimationFrame", (handle: number) => {
  domWindow.clearTimeout(handle as unknown as Parameters<typeof domWindow.clearTimeout>[0])
})
Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", { value: true, configurable: true, writable: true })

export function resetDomEnvironment(baseUrl: string): void {
  domWindow.happyDOM.setURL(`${baseUrl}/`)
  domWindow.localStorage.clear()
  domWindow.sessionStorage.clear()
  for (const cookie of domWindow.document.cookie.split(";")) {
    const name = cookie.split("=")[0]?.trim()
    if (name) domWindow.document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`
  }
  domWindow.document.body.innerHTML = ""
  domWindow.document.title = ""
}
