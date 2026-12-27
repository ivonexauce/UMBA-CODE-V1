import { createContext, useContext, type AnchorHTMLAttributes, type MouseEvent, type ReactNode } from "react"

export interface RouterValue {
  path: string
  navigate: (to: string, options?: { replace?: boolean }) => void
}

export const RouterContext = createContext<RouterValue>({
  path: "/",
  navigate: () => {},
})

export function useRouter(): RouterValue {
  return useContext(RouterContext)
}

interface LinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> {
  to: string
  children: ReactNode
}

export function isExternalHref(href: string): boolean {
  return /^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith("//")
}

export function Link({ to, children, onClick, target, ...rest }: LinkProps) {
  const router = useRouter()
  const external = isExternalHref(to)

  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    onClick?.(event)
    if (event.defaultPrevented) return
    if (external || target === "_blank" || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    if (event.button !== 0) return
    event.preventDefault()
    router.navigate(to)
  }

  return (
    <a
      href={to}
      target={target}
      onClick={handleClick}
      {...(external && target !== "_blank" ? { rel: "noopener noreferrer" } : {})}
      {...rest}
    >
      {children}
    </a>
  )
}
