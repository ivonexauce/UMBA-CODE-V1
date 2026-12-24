// Phase D3 — JSON-RPC client for OPENCODE_DRIVE's UI endpoint (packages/protocol/src/simulation.ts).
export async function connect(url: string) {
  const socket = new WebSocket(url)
  await new Promise<void>((resolve, reject) => {
    socket.onopen = () => resolve()
    socket.onerror = (e) => reject(e)
  })
  let id = 0
  const pending = new Map<number, (v: any) => void>()
  socket.onmessage = (event) => {
    const msg = JSON.parse(String(event.data))
    pending.get(msg.id)?.(msg)
  }
  async function call(method: string, params?: any, timeout = 20000) {
    const cur = ++id
    return await new Promise<any>((resolve) => {
      const timer = setTimeout(() => { pending.delete(cur); resolve({ timeout: true, method }) }, timeout)
      pending.set(cur, (v) => { clearTimeout(timer); pending.delete(cur); resolve(v) })
      socket.send(JSON.stringify({ jsonrpc: "2.0", id: cur, method, ...(params ? { params } : {}) }))
    })
  }
  const hs = await call("simulation.handshake", {
    client: { name: "umba-phase-d3", version: "1.0" },
    expectedRole: "ui",
    offeredVersions: [1],
    requiredCapabilities: [],
    optionalCapabilities: [],
  })
  if (hs.error) throw new Error(`handshake failed: ${JSON.stringify(hs.error)}`)
  const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))
  async function state() { return (await call("ui.state")).result }
  async function snapshot() { return (await call("ui.snapshot")).result }
  async function click(semantic: string, x = 0, y = 0) {
    const st = await state()
    const el = st?.elements?.find((e: any) => e.id === semantic)
    if (!el) throw new Error(`no semantic element ${semantic} in ui.state`)
    return await call("ui.click", { target: el.num, x, y, semantic: { id: semantic } })
  }
  async function press(key: string, modifiers?: any) { return await call("ui.press", { key, ...(modifiers ? { modifiers } : {}) }) }
  async function type(text: string) { return await call("ui.type", { text }) }
  async function enter() { return await call("ui.enter") }
  async function arrow(direction: string) { return await call("ui.arrow", { direction }) }
  async function capture(path: string) {
    const r = (await call("ui.captureImage")).result
    if (r?.data) {
      await Bun.write(path, Buffer.from(r.data, "base64"))
      return { path, width: r.width, height: r.height, scale: r.scale }
    }
    return { error: r }
  }
  return { call, state, snapshot, click, press, type, enter, arrow, capture, sleep, close: () => socket.close() }
}
