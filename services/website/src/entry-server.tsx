import { renderToString } from "react-dom/server"
import { App } from "./App"
import { RouterContext } from "./router"
import { normalizePath } from "./lib/format"

export function render(path: string): string {
  const normalized = normalizePath(path)
  return renderToString(
    <RouterContext.Provider value={{ path: normalized, navigate: () => {} }}>
      <App path={normalized} />
    </RouterContext.Provider>,
  )
}
