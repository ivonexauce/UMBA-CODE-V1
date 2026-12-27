export type MetricType = "counter" | "gauge"
export type MetricLabels = Record<string, string | number | boolean>

interface Sample {
  labels: MetricLabels
  value: number
}

interface MetricFamily {
  type: MetricType
  samples: Map<string, Sample>
}

const families = new Map<string, MetricFamily>()

function labelKey(labels: MetricLabels): string {
  return Object.keys(labels)
    .sort()
    .map((key) => `${key}=${String(labels[key])}`)
    .join("\u0000")
}

function family(name: string, type: MetricType): MetricFamily {
  const existing = families.get(name)
  if (existing) return existing
  const created: MetricFamily = { type, samples: new Map() }
  families.set(name, created)
  return created
}

export function incrementCounter(name: string, labels: MetricLabels = {}, amount = 1): void {
  const target = family(name, "counter")
  const key = labelKey(labels)
  const sample = target.samples.get(key)
  if (sample) sample.value += amount
  else target.samples.set(key, { labels: { ...labels }, value: amount })
}

export function setGauge(name: string, value: number, labels: MetricLabels = {}): void {
  const target = family(name, "gauge")
  target.samples.set(labelKey(labels), { labels: { ...labels }, value })
}

export function resetMetrics(): void {
  families.clear()
}

export function metricValue(name: string, labels: MetricLabels = {}): number {
  return families.get(name)?.samples.get(labelKey(labels))?.value ?? 0
}

function escapeLabel(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n")
}

function renderLabels(labels: MetricLabels): string {
  const entries = Object.entries(labels).sort(([a], [b]) => a.localeCompare(b))
  if (entries.length === 0) return ""
  return `{${entries.map(([key, value]) => `${key}="${escapeLabel(String(value))}"`).join(",")}}`
}

/** Prometheus text exposition format (version 0.0.4). */
export function renderMetrics(): string {
  const lines: string[] = []
  for (const [name, target] of [...families.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    lines.push(`# TYPE ${name} ${target.type}`)
    for (const sample of [...target.samples.values()].sort((a, b) =>
      labelKey(a.labels).localeCompare(labelKey(b.labels)),
    )) {
      lines.push(`${name}${renderLabels(sample.labels)} ${Number.isFinite(sample.value) ? sample.value : 0}`)
    }
  }
  return `${lines.join("\n")}\n`
}
