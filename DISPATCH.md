# Dispatch doctrine (lean)

How an orchestrator scopes, routes, dispatches, verifies and records work across several agent
harnesses (**codex / agy / opencode / Claude**, or any mix). One page. Feed it to any harness —
`codex exec "$(doctrine) -- <task>"`, an agy brief preamble, an opencode `/doctrine` command, a
Claude skill. `bin/doctrine` in this repo just prints this file so every harness loads the same
text.

## 1. The orchestrator must outlive its workers
Scope it → brief it → dispatch it → verify it → integrate it. Don't burn your own budget doing
what a briefed contractor could. If a step repeats twice, it becomes a script, not agent work.

## 2. Route by job shape
| Job | Send to | Why |
|---|---|---|
| Runs commands: logic, sim, tests, build, infra/API wiring | **a shell-capable worker** (e.g. `codex exec -s workspace-write -C <repo>`) | has a real shell + its own quota |
| Authoring: docs, data, UI code, translations | **a cheap authoring model** (e.g. agy — Flash for mechanical, a bigger model for harder) | cheap; writes files, no shell |
| Independent review, tricky logic/design judgement | **a second, stronger model or a Claude subagent** | an honest second opinion |
| Web lookup / heavier one-shot from a weak local model | `ask-harness <claude\|codex\|agy> "<q>"` | returns only the answer |
| Needs a browser, the full conversation context, or human judgement | **keep it yourself** | can't be briefed cold |

## 3. One job per brief
One worker invocation per task. **Cap concurrency low** (≈2; one slot per account for
per-account quotas). Always redirect stdin from `/dev/null` — many CLIs hang waiting on it.
**Never relaunch a brief that is still running** — duplicate launches have burned an entire
multi-hour quota window in minutes. Check your dispatcher's status first; write the next brief
while you wait.

## 4. Briefs are self-contained
A worker starts with zero conversation context. Give it: the goal in one line; the exact files
to read first ("do not explore the whole repo"); the directories it may edit and the ones it must
not touch (name the other workers running now); the rules (do not commit; keep tests + typecheck
green; write a failing test first for each defect); the exact test command to run; and the
required final line — **files changed, test counts, what is NOT done**. Keep it short.

## 5. The worker never approves itself
A worker's "passed" is a claim until you ran it. Order: (1) one subagent applies every patch in a
clean worktree and runs typecheck / touched tests / full suite / build; (2) **you** re-run the
full suite yourself before a fast-forward merge; (3) drop duplicate or conflicting patches, squash
a deliberate failing test with its fix; (4) the cheapest authoring model's output is the
least-checked — review it with a stronger one. Commit with an explicit list of known paths only.

## 6. Sandbox limits are real
A sandboxed worker often can't open sockets and can't `git commit` (its `.git` is read-only).
Brief it for socket-free tests; **you** run the real socket tests and commit. An authoring-only
model can't run commands at all; you run the tests. A green exit code from a worker that was
denied network or filesystem permission can hide an empty result — **verify the artifact, not the
exit code**.

## 7. Guardrails
- **Push**: every new project gets its own repo; confirm its intended visibility (public vs
  private) *before* the first push, and never print a remote URL that leaks a private path.
- **Secrets**: never print tokens, keys or passphrases. Use an at-rest tool (e.g. `age`) for
  anything that must be stored.
- **Destructive / outward actions** — deleting data, moving files, spending money, messaging
  people, rotating credentials, shipping a runtime change — ask the human first. Record blocked
  human steps somewhere durable and keep working on what doesn't depend on them.
- **Kill by PID**, never `pkill -f <pattern>` that also matches your own shell.
- Writing structured files (Markdown/JSON) through a shell heredoc is fragile and some harnesses
  reject it — use a file-write tool, and `mv` old directories aside instead of `rm -rf`.
- In `zsh`, `$VAR` does not word-split — use `${=VAR}` or explicit arguments.

## 8. Record everything
Update your task ledger after every dispatch and merge, and mirror task state into whatever
tracker the project uses. Keep the record durable enough that a fresh session — or a different
harness — can pick the work up cold.
