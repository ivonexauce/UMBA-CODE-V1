export function normalizePath(input: string): string {
  const withoutQuery = input.split(/[?#]/, 1)[0] ?? "/"
  let path = withoutQuery.startsWith("/") ? withoutQuery : `/${withoutQuery}`
  path = path.replace(/\/{2,}/g, "/")
  if (path.length > 1) path = path.replace(/\/+$/, "")
  return path || "/"
}

export function splitHash(input: string): { path: string; hash: string } {
  const index = input.indexOf("#")
  if (index === -1) return { path: normalizePath(input), hash: "" }
  return { path: normalizePath(input.slice(0, index) || "/"), hash: input.slice(index + 1) }
}

export function formatDateLabel(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B"
  const units = ["B", "KB", "MB", "GB", "TB"]
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  const value = bytes / 1024 ** exponent
  return `${value >= 10 || exponent === 0 ? Math.round(value) : value.toFixed(1)} ${units[exponent]}`
}

export function formatTimestamp(ms: number | string | null | undefined): string {
  if (ms === null || ms === undefined || ms === "") return "—"
  const date = new Date(ms)
  if (Number.isNaN(date.getTime())) return "—"
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
}

export function formatDateTime(ms: number | string | null | undefined): string {
  if (ms === null || ms === undefined || ms === "") return "—"
  const date = new Date(ms)
  if (Number.isNaN(date.getTime())) return "—"
  return date.toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}
