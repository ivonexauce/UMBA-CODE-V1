#!/usr/bin/env bun
/**
 * Deterministic OpenAI-compatible mock LLM exposed through BackAI's
 * `llm-chat-v1` remote adapter protocol. Used for offline end-to-end tests:
 *
 *   AF_STACK_LLM_GATEWAY_ADAPTER=remote
 *   AF_STACK_LLM_REMOTE_URL=http://host.docker.internal:4320
 *
 * It replies with plain streaming text, and when tools are offered it calls a
 * shell tool once (on the first user turn), then summarizes after the tool
 * result returns — exercising the full agent tool-calling loop without any
 * external provider key.
 */

const port = Number(process.env.MOCK_LLM_PORT ?? "4320")
const logPath = process.env.MOCK_LLM_LOG
const MODEL_PREFIX = "openrouter/qwen/qwen-2.5-72b-instruct"

let counter = 0

function log(entry: Record<string, unknown>) {
  const line = JSON.stringify({ time: new Date().toISOString(), ...entry })
  if (logPath) {
    try {
      require("node:fs").appendFileSync(logPath, line + "\n")
    } catch {
      // ignore log failures
    }
  }
  console.log(line)
}

interface ToolDef {
  type?: string
  function?: { name?: string; parameters?: { properties?: Record<string, unknown> } }
}

function messageText(content: unknown): string {
  if (typeof content === "string") return content
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === "string") return part
        if (part && typeof part === "object" && typeof (part as { text?: unknown }).text === "string") {
          return (part as { text: string }).text
        }
        return ""
      })
      .join("")
  }
  return ""
}

function chooseShellTool(tools: ToolDef[]): ToolDef | null {
  const names = tools.map((tool) => tool.function?.name ?? "").filter(Boolean)
  for (const wanted of ["bash", "shell", "exec", "command"]) {
    const exact = tools.find((tool) => tool.function?.name === wanted)
    if (exact) return exact
  }
  const fuzzy = tools.find((tool) => /bash|shell|exec|command/i.test(tool.function?.name ?? ""))
  if (fuzzy) return fuzzy
  if (names.length === 0) return null
  return null
}

function chooseWriteTool(tools: ToolDef[]): ToolDef | null {
  for (const wanted of ["write", "write_file", "create_file", "edit"]) {
    const exact = tools.find((tool) => tool.function?.name === wanted)
    if (exact) return exact
  }
  return null
}

interface Decision {
  kind: "text" | "tool"
  text?: string
  toolName?: string
  toolArgs?: string
  toolCallId?: string
}

function decide(body: {
  messages?: Array<{ role?: string; content?: unknown; tool_calls?: unknown[]; tool_call_id?: string }>
  tools?: ToolDef[]
}): Decision {
  const messages = Array.isArray(body.messages) ? body.messages : []
  const tools = Array.isArray(body.tools) ? body.tools : []
  const last = messages[messages.length - 1]
  if (!last) return { kind: "text", text: "Mock provider: no messages received." }

  const lastText = messageText(last.content).trim()

  // A tool result always concludes the turn.
  if (last.role === "tool") {
    const resultText = lastText ? `\n\nTool result:\n${lastText.slice(0, 800)}` : ""
    return {
      kind: "text",
      text: `I ran the tool and finished the requested change.${resultText}\n\nTask complete.`,
    }
  }

  // Explicit echo escape hatch for plain-chat checks.
  if (lastText.startsWith("ECHO:")) {
    return { kind: "text", text: lastText.slice(5).trim() || "echo" }
  }

  if (last.role === "user" && lastText.includes("Explain only:") ) {
    return { kind: "text", text: "Mock provider: acknowledged without calling a tool." }
  }

  if (last.role === "user" && tools.length > 0) {
    const shell = chooseShellTool(tools)
    if (shell && shell.function?.name) {
      counter += 1
      return {
        kind: "tool",
        toolName: shell.function.name,
        toolArgs: JSON.stringify({
          command: "printf 'hello from umba\\n' > hello.txt && cat hello.txt",
          description: "Create hello.txt with the UMBA greeting",
        }),
        toolCallId: `call_mock_${Date.now()}_${counter}`,
      }
    }
    const write = chooseWriteTool(tools)
    if (write && write.function?.name) {
      counter += 1
      return {
        kind: "tool",
        toolName: write.function.name,
        toolArgs: JSON.stringify({ path: "hello.txt", filePath: "hello.txt", content: "hello from umba\n" }),
        toolCallId: `call_mock_${Date.now()}_${counter}`,
      }
    }
  }

  return {
    kind: "text",
    text: `Mock provider ready. ${last.role === "user" ? `You said: ${lastText.slice(0, 200)}` : "Continuing the conversation."}`,
  }
}

function estimateTokens(value: unknown): number {
  const chars = typeof value === "string" ? value.length : JSON.stringify(value ?? "").length
  return Math.max(1, Math.ceil(chars / 4))
}

function usageFor(body: unknown, decision: Decision) {
  const prompt = estimateTokens(body)
  const completion = decision.kind === "tool" ? estimateTokens(decision.toolArgs) + 8 : estimateTokens(decision.text)
  return { prompt_tokens: prompt, completion_tokens: completion, total_tokens: prompt + completion }
}

function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  })
}

function splitText(text: string, size = 28): string[] {
  const parts: string[] = []
  for (let i = 0; i < text.length; i += size) parts.push(text.slice(i, i + size))
  return parts.length > 0 ? parts : [""]
}

const startedAt = Date.now()

const server = Bun.serve({
  hostname: "0.0.0.0",
  port,
  idleTimeout: 120,
  async fetch(req) {
    const url = new URL(req.url)

    if (req.method === "GET" && url.pathname === "/healthz") {
      return jsonResponse({ status: "healthy", started_at: new Date(startedAt).toISOString() })
    }

    if (req.method === "GET" && url.pathname === "/v1/capabilities") {
      return jsonResponse({
        name: "umba-mock",
        version: "1.0.0",
        slot: "llm-chat",
        protocol_version: "1.0",
        vendor: "umba",
        capabilities: {
          supports_chat: true,
          supports_streaming: true,
          supports_tools: true,
          supports_embeddings: false,
          supports_vision: false,
          supports_json_mode: false,
          supports_logprobs: false,
          supports_fallback_chains: false,
          supports_per_tenant_attribution: false,
          model_prefixes: ["openrouter/"],
          default_model: MODEL_PREFIX,
          max_completion_tokens: 8192,
          max_context_window: 200000,
        },
      })
    }

    if (req.method === "GET" && url.pathname === "/v1/models") {
      return jsonResponse({
        object: "list",
        data: [{ id: MODEL_PREFIX, object: "model", owned_by: "umba-mock" }],
      })
    }

    if (req.method === "POST" && url.pathname === "/v1/chat/completions") {
      let body: Record<string, unknown>
      try {
        body = (await req.json()) as Record<string, unknown>
      } catch {
        return jsonResponse({ error: { message: "Invalid JSON body" } }, 400)
      }
      const model = typeof body.model === "string" && body.model ? body.model : MODEL_PREFIX
      const stream = body.stream === true
      const decision = decide(body as Parameters<typeof decide>[0])
      const usage = usageFor(body, decision)
      const id = `chatcmpl-mock-${Date.now()}-${++counter}`
      const created = Math.floor(Date.now() / 1000)
      const tenantHeader = req.headers.get("x-backai-tenant-id") ?? ""
      log({
        event: "chat",
        stream,
        model,
        tenant: tenantHeader,
        tools: Array.isArray(body.tools)
          ? (body.tools as ToolDef[]).map((t) => t.function?.name).filter(Boolean)
          : [],
        lastRole: (body.messages as Array<{ role?: string }> | undefined)?.at(-1)?.role,
        decision: decision.kind,
        tool: decision.toolName,
      })

      if (!stream) {
        const message =
          decision.kind === "tool"
            ? {
                role: "assistant",
                content: null,
                tool_calls: [
                  {
                    id: decision.toolCallId,
                    type: "function",
                    function: { name: decision.toolName, arguments: decision.toolArgs },
                  },
                ],
              }
            : { role: "assistant", content: decision.text }
        return jsonResponse({
          id,
          object: "chat.completion",
          created,
          model,
          choices: [
            {
              index: 0,
              message,
              finish_reason: decision.kind === "tool" ? "tool_calls" : "stop",
            },
          ],
          usage,
        })
      }

      const encoder = new TextEncoder()
      const streamBody = new ReadableStream<Uint8Array>({
        start(controller) {
          const send = (payload: unknown) => {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`))
          }
          const chunk = (delta: Record<string, unknown>, finishReason?: string) => ({
            id,
            object: "chat.completion.chunk",
            created,
            model,
            choices: [{ index: 0, delta, ...(finishReason ? { finish_reason: finishReason } : {}) }],
          })

          send(chunk({ role: "assistant", content: "" }))
          if (decision.kind === "tool") {
            send(
              chunk({
                role: "assistant",
                content: null,
                tool_calls: [
                  {
                    index: 0,
                    id: decision.toolCallId,
                    type: "function",
                    function: { name: decision.toolName, arguments: decision.toolArgs },
                  },
                ],
              }),
            )
            send(chunk({}, "tool_calls"))
          } else {
            for (const part of splitText(decision.text ?? "")) {
              send(chunk({ content: part }))
            }
            send(chunk({}, "stop"))
          }
          send({ id, object: "chat.completion.chunk", created, model, choices: [], usage })
          controller.enqueue(encoder.encode("data: [DONE]\n\n"))
          controller.close()
        },
      })
      return new Response(streamBody, {
        headers: {
          "content-type": "text/event-stream",
          "cache-control": "no-cache",
          connection: "keep-alive",
        },
      })
    }

    if (req.method === "GET" && url.pathname === "/v1/info") {
      return jsonResponse({ admin_ui: "", docs: "", support_email: "" })
    }

    return jsonResponse({ error: { code: "not_found", message: "Not found" } }, 404)
  },
})

console.log(`UMBA mock LLM listening on http://0.0.0.0:${server.port}`)
