import type { Plugin } from "@opencode-ai/plugin"
import type { Event } from "@opencode-ai/sdk"
import fs from "fs"

// State file for /statusbar command to read
const STATE_FILE = `${process.env.HOME}/.local/state/opencode/statusbar_tokens.json`

// Current local default model + its Ollama context window.
// context_limit should mirror OLLAMA_CONTEXT_LENGTH in
// ~/.config/systemd/user/ollama.service (currently 32768 / 32K).
// Override without editing code via env OPENCODE_CONTEXT_LIMIT.
const DEFAULT_MODEL_ID = "qwen4-35b-a3b-uncensored:q6_k"
const CONTEXT_LIMIT =
    Number.parseInt(process.env.OPENCODE_CONTEXT_LIMIT ?? "", 10) || 32768

function writeState() {
    try {
        const data = {
            total_input: totalInputTokens,
            total_output: totalOutputTokens,
            provider_id: lastProviderId || "ollama",
            model_id: lastModelId || DEFAULT_MODEL_ID,
            context_limit: CONTEXT_LIMIT,
        }
        fs.writeFileSync(STATE_FILE, JSON.stringify(data))
    } catch { /* silent fail */ }
}

// ── plugin state ──────────────────────────────────────────────────
let totalInputTokens = 0
let totalOutputTokens = 0
let totalCost = 0
let lastModelId = ""
let lastProviderId = ""
let lastToastTime = 0
let sessionStartTime = Date.now()
let rateLimitRemaining: number | null = null
let rateLimitLimit: number | null = null

// ── helpers ────────────────────────────────────────────────────────
function elapsed(): string {
  const s = Math.round((Date.now() - sessionStartTime) / 1000)
  const m = Math.floor(s / 60)
  return `${m}m${s % 60}s`
}

function rateLimitLabel(): string {
  return rateLimitRemaining !== null
    ? `${rateLimitRemaining}/${rateLimitLimit}`
    : "local (N/A)"
}

function totalTokens(): number {
  return totalInputTokens + totalOutputTokens
}

// ── plugin ─────────────────────────────────────────────────────────
export default (async ({ client }) => {
  // Welcome toast on plugin load
  client.tui
    .showToast({
      body: {
        title: "📊 Status Monitor",
        message: "Tracking tokens, cost & rate-limits",
        variant: "info",
        duration: 3000,
      },
    })
    .catch(() => {})

  return {
    // ── rate-limit headers ────────────────────────────────────────
    "chat.headers": async (_input, output) => {
      const h = output.headers
      if (h["x-ratelimit-remaining"]) {
        rateLimitRemaining = Number.parseInt(h["x-ratelimit-remaining"])
        rateLimitLimit = Number.parseInt(h["x-ratelimit-limit"] ?? "0")

        const pct = (rateLimitRemaining / rateLimitLimit) * 100
        if (pct < 10) {
          const now = Date.now()
          if (now - lastToastTime > 120_000) {
            lastToastTime = now
            client.tui
              .showToast({
                body: {
                  title: "⚠️ Rate Limit Low",
                  message: `${rateLimitRemaining}/${rateLimitLimit} remaining`,
                  variant: "warning",
                  duration: 8000,
                },
              })
              .catch(() => {})
          }
        }
      }
    },

    // ── event bus ─────────────────────────────────────────────────
    event: async ({ event: ev }: { event: Event }) => {
      try {
        switch (ev.type) {
          // ── track tokens & cost ─────────────────────────────────
          case "message.updated": {
             const msg = ev.properties.info
             if (msg.role === "assistant") {
               totalInputTokens += msg.tokens.input
               totalOutputTokens += msg.tokens.output
               totalCost += msg.cost
               lastModelId = msg.modelID ?? lastModelId
               lastProviderId = msg.providerID ?? lastProviderId
               writeState() // Update state file for /statusbar command
             }
             break
           }

          // ── periodic summary (every 5 min on idle) ──────────────
          case "session.status": {
            if (ev.properties.status.type === "idle") {
              const now = Date.now()
              if (now - lastToastTime > 300_000) {
                lastToastTime = now
                client.tui
                  .showToast({
                    body: {
                      title: `📊 ${lastProviderId || "local"}/${lastModelId || "?"}`,
                      message:
                        `⏱ ${elapsed()} · 🪙 ${totalTokens().toLocaleString()} tok · $${totalCost.toFixed(4)} · ⚡ ${rateLimitLabel()}`,
                      variant: "info",
                      duration: 5000,
                    },
                  })
                  .catch(() => {})
              }
            }
            break
          }

          // ── context compaction ──────────────────────────────────
          case "session.compacted": {
            client.tui
              .showToast({
                body: {
                  title: "🔄 Context Compacted",
                  message: "Session compacted to free context window",
                  variant: "info",
                  duration: 4000,
                },
              })
              .catch(() => {})
            break
          }

          // ── git branch change ───────────────────────────────────
          case "vcs.branch.updated": {
            const branch = ev.properties.branch ?? "(unknown)"
            client.tui
              .showToast({
                body: {
                  title: "🌿 Branch",
                  message: `Switched to ${branch}`,
                  variant: "info",
                  duration: 3000,
                },
              })
              .catch(() => {})
            break
          }

          // ── session errors ──────────────────────────────────────
          case "session.error": {
            const err = ev.properties.error
            const text = err
              ? "data" in err
                ? err.data.message ?? String(err)
                : String(err)
              : "Unknown error"
            client.tui
              .showToast({
                body: {
                  title: "❌ Session Error",
                  message: text,
                  variant: "error",
                  duration: 8000,
                },
              })
              .catch(() => {})
            break
          }
        }
      } catch {
        // silently ignore plugin errors — never break the session
      }
    },
  }
}) satisfies Plugin
