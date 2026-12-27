# Upstream proposal (draft — NOT filed)

> This is a ready-to-file write-up for **sst/opencode**, kept here as documentation.
> It has deliberately **not** been opened as a PR/issue. It is grounded in the `dev`
> branch source as of 2026-12-27.

## Title

Warn when auto-compaction can never fire because the model's context window is unknown

## The problem

A local / self-hosted OpenAI-compatible model (Ollama, llama-server, vLLM, …) usually has **no
context-window metadata**: it isn't in models.dev, and the user didn't set `limit.context` in
`opencode.json`. With `compaction.auto` on (the default), the user reasonably expects long
sessions to be summarized automatically. They are not — **silently**. The session grows until
the backing server rejects the request (e.g. llama-server: `request (N tokens) exceeds the
available context size`) and the TUI appears to hang. Nothing ever told the user why.

This is not a bug in the compaction logic — it's a **deliberate** design choice, but one with no
user-facing signal.

## Where it lives (grounded in source)

`packages/core/src/session/compaction.ts`:

- `calculateCeiling(limit, buffer)` (~L1262): when the input window is unknown,
  `inputWindow(limit) <= 0`, so it returns `Number.POSITIVE_INFINITY`.
  ```ts
  // With no window at all, only a provider rejection can limit the request.
  const window = inputWindow(limit)
  if (window <= 0) return Number.POSITIVE_INFINITY
  ```
- `due(context, ceiling, estimate)` (~L475) triggers only when
  `total(estimate) >= ceiling`. With `ceiling === Infinity`, this is **never** true → automatic
  compaction never fires.
- `selectModel` (~L297) even documents it:
  ```ts
  // An unknown window never triggers auto compaction, but the compaction
  // request still needs a size to aim for.
  ```
  (`UNKNOWN_WINDOW = 200_000` is used only to *size* a compaction request once something else
  triggers it — e.g. a `reason: "overflow"` provider rejection — not to *trigger* one.)

So the behaviour is correct and intentional: opencode would rather never auto-compact than guess
a window and compact a model that actually has a huge one. The gap is **discoverability**.

## Proposed change (small, safe, non-behavioural)

When a session's active model has an **unknown context window** AND `compaction.auto` is on, emit
a **one-time** warning (log + a TUI toast) on that session, e.g.:

> Automatic compaction is on, but this model has no known context window, so it will never
> trigger. Set `limit.context` for this model in your config to enable it.

- Does **not** change the trigger logic (no risk of compacting a large-window model wrongly).
- Fires at most once per session (guard a boolean on session state), next to where `selectModel`
  / the first `due()` check sees `calculateCeiling(...) === Infinity`.
- Optionally: mention `limit.context` in the "custom provider" docs
  (`services/site/src/docs/content/*/compaction.mdx` and the providers page).

## Why not auto-pick a default window

Because a wrong small default would silently truncate a model that genuinely has a large window —
exactly the failure the current code avoids. A visible warning puts the choice back in the user's
hands without a behavioural regression. (A *config-level* opt-in like
`compaction.assumeContext: 32768` would also be acceptable, but the warning alone fixes the
discoverability problem with the least surface area.)

## Workaround users have today (what this repo ships)

Set it explicitly per model — see this repo's `opencode.json` and README tuning note #2:

```json
"limit": { "context": 32768, "output": 8192 }
```

Pair with `OLLAMA_CONTEXT_LENGTH=32768` on the Ollama service so the declared window matches the
server's real one.
