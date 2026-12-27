# Skill: dispatch to other agent harnesses (web search & heavy tasks)

You (the local qwen4 model) can delegate work to stronger / web-connected agent harnesses by
running the dispatcher script with your **bash tool**. Use this whenever the user asks for
up-to-date information, a web search, current events/prices/versions, or a task that benefits from
another harness.

## The dispatcher

```
~/bin/ask-harness <claude|codex|agy> "<task text>"
```

It prints ONLY the chosen harness's text answer to stdout. All three can search the web:

- `agy`    — Gemini, Google-grounded. **Default for a quick web lookup** (fast, cheap).
- `claude` — Claude Code with WebSearch/WebFetch. Best for careful research with cited sources.
- `codex`  — Codex with live web_search. Good alternate; a bit noisier output.

## How to use it

1. When a web lookup / fresh fact is needed, call the bash tool, e.g.:
   `~/bin/ask-harness agy "What is the current stable version of X? One line, with a source."`
2. Read stdout and relay the answer to the user (keep the source links).
3. If one harness errors or is rate-limited, retry with another (agy -> claude -> codex).

## Rules
- Do NOT scrape localhost URLs yourself; for anything on the public web, dispatch via ask-harness.
- Keep the task text self-contained (the harness has no chat history).
- One dispatch per question; don't fan out to all three unless comparing.
- These call cloud APIs (cost/quota) — use the cheapest that fits (agy first for simple lookups).
