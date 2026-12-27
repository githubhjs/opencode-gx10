# opencode-gx10

An opinionated [opencode](https://github.com/sst/opencode) setup for running **local LLMs
(Ollama) as a reliable coding/agent companion** on a single workstation — tuned on an
**NVIDIA GB10 / ASUS Ascent GX10** (DGX Spark class: aarch64, 121 GB unified memory) running
`Qwen4-35B-A3B` locally.

opencode works with local models out of the box, but several defaults bite hard when the
"model" is a 3B-active local MoE instead of a frontier cloud model. This repo is the config +
tooling + **hard-won tuning notes** that make it stable.

> This is **configuration and tooling**, not a fork of opencode's source. Drop it next to your
> opencode config and adapt.

## What's here

```
opencode.json            # the config: agents, commands, compaction, per-model limits
instructions/            # agent persona + skills loaded into every prompt
  gx10-pet.md            #   local pet persona (concise, tool-economical)
  dispatch-harness.md    #   teaches the local model to dispatch web/heavy tasks to other harnesses
  freellmapi-fallback.md #   optional cloud-router fallback
plugins/
  status-monitor.ts      # token/cost/rate-limit toast + /statusbar state file
bin/
  ask-harness            # one-shot dispatch to claude|codex|agy (web search / heavy tasks)
  age-pass               # non-interactive age passphrase encrypt/decrypt via a pty
  doctrine               # print DISPATCH.md so any harness loads the same dispatch doctrine
DISPATCH.md              # the one-page, harness-agnostic dispatch doctrine
install.sh               # one-command install into ~/.config/opencode + ~/bin (idempotent)
upstream/PROPOSAL.md     # grounded write-up of the one upstream fix (not a filed PR)
```

### Agents (all share one loaded Ollama model → no extra memory)
- **`pet`** — default; thinking OFF (stable tool-calls), tool-economical, status = read the ledger.
- **`pet-light`** — fast short Q&A.
- **`pet-think`** — same model, thinking ON, for multi-step hard problems.
- **`pet-free`** — fallback to a cloud router when Ollama is busy/down.

### Commands
- **`/websearch <q>`** — dispatch a web search to agy→claude→codex, summarized with sources.
- **`/dispatch <claude|codex|agy> <task>`** — one-shot dispatch to a named harness.
- **`/continue`** — resume: read the ledger, summarize progress + TODOs, propose ONE safe next
  step, then stop for confirmation (no blind action; dispatch heavy work out).
- **`/status`** — session dashboard (model, git, memory).
- **`/doctrine`** — print `DISPATCH.md`, the one-page dispatch doctrine (how to scope, route,
  dispatch, verify, guard and record work across codex/agy/opencode/Claude). `bin/doctrine` prints
  the same file so codex (`codex exec "$(doctrine) -- <task>"`) and agy can load it too.

## The tuning notes (why this exists)

These are the fixes that turned a flaky local-opencode into a stable one:

1. **`think: false` on the model.** Thinking/reasoning local MoEs (qwen4 class, 3B active)
   intermittently emit a tool call with **empty arguments**, and opencode then does
   `JSON.parse("")` → `invalid tool call arguments for "bash": unexpected end of JSON input`.
   Turning thinking off fixes it. Keep a separate `pet-think` agent for when you actually want
   reasoning.

2. **Set `limit.context` per model, or auto-compaction never fires.** opencode's
   `compaction.auto` is **on by default**, but for an OpenAI-compatible/Ollama model it does
   **not know the context window** unless you declare it. Without `limit.context`, opencode lets
   a session grow until `llama-server` itself errors at the ctx limit
   (`request (N tokens) exceeds the available context size`) and the TUI appears to hang.
   Fix: set `"limit": { "context": 32768, "output": 8192 }` on each local model so compaction
   triggers *before* the wall. Pair with `OLLAMA_CONTEXT_LENGTH=32768` on the Ollama service.

3. **`OLLAMA_NUM_PARALLEL=1` for single-user.** Gives the whole context window to one slot and
   keeps the prefix cache stable across turns (subsequent turns only prefill new tokens).

4. **Keep the context window modest (32K), not huge.** On GB10 the KV cache is cheap, but a big
   window just lets sessions grow bigger and makes each turn's prefill slower. 32K + compaction
   beats 256K.

5. **Guardrail the pet prompt.** A 3B-active model + a vague prompt + the full toolset will
   wander (speculative `docker`/`curl`/service probes), blow up context, and time out. Tell it:
   finish in 1-2 tool calls, never probe the system, status questions = read the ledger tail.
   This took `/continue`-style prompts from 120 s+ runaway to ~20 s.

6. **`codex exec` rejects `-a`.** In recent codex-cli (0.167+), `codex exec` does not accept
   `--ask-for-approval`/`-a` (that's a TUI flag). `ask-harness` calls
   `codex --search exec --skip-git-repo-check --sandbox read-only "$Q"`.

7. **Model choice matters more than any harness tweak.** No harness can fix a model's weak
   tool-calling. Uncensored finetunes tend to *degrade* strict-JSON/tool-call adherence; prefer
   an agentic-tuned model. As of late 2026, `inclusionAI/Agent-Venus-35BA3B` (Apache-2.0, RL'd
   on the Qwen4-35B-A3B base for tool/skill use) is a strong drop-in candidate and runs on the
   same Ollama via `ollama run hf.co/bartowski/Agent-Venus-35BA3B-GGUF:Q4_K_M`.

## Suggested Ollama service env

```ini
Environment="OLLAMA_FLASH_ATTENTION=1"
Environment="OLLAMA_KV_CACHE_TYPE=q8_0"
Environment="OLLAMA_NUM_PARALLEL=1"
Environment="OLLAMA_MAX_LOADED_MODELS=1"
Environment="OLLAMA_KEEP_ALIVE=1h"
Environment="OLLAMA_CONTEXT_LENGTH=32768"
```

## Install

1. Install [opencode](https://github.com/sst/opencode) and [Ollama](https://ollama.com);
   pull a tool-capable local model.
2. Lay down the config + tooling with the installer (idempotent; backs up anything it would
   overwrite to `<file>.bak-<ts>`):
   ```sh
   ./install.sh --dry-run    # preview — writes nothing
   ./install.sh              # copy opencode.json, instructions/, plugins/ → ~/.config/opencode
                             # and bin/* → ~/bin (or ~/.local/bin)
   ```
   Override targets with `OPENCODE_CONFIG_DIR=…` / `BIN_DIR=…`. Or do step 2 by hand: copy
   `opencode.json`, `instructions/`, `plugins/` into `~/.config/opencode/` and `bin/*` onto PATH.
3. Edit `~/.config/opencode/opencode.json` for your model names/paths. Fill in `freellmapi` only
   if you use a local cloud-router; otherwise remove that provider.
4. `ask-harness` needs the `claude`, `codex`, and/or `agy` CLIs on PATH for dispatch;
   `age-pass` needs [`age`](https://github.com/FiloSottile/age).

## Upstream

`upstream/PROPOSAL.md` is a grounded write-up of the one real opencode-side fix behind tuning
note #2 (auto-compaction silently never fires for a model with an unknown context window). It is
documentation, not a filed PR.

## License

MIT. opencode itself is MIT (sst/opencode); this repo only contains config, prompts, and
small helper scripts.
