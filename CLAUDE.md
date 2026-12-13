# CLAUDE.md: approve-gate

This is the brief for working on this repo. Read it before changing anything.

## What this is

approve-gate is an MCP proxy written in TypeScript. It sits between an agent and any MCP server:

- Reads pass straight through to the upstream server.
- Writes are held until a person approves that exact call in an inbox.
- Any tool the policy doesn't list is refused.

It belongs to a public portfolio family of "-gate" repos (watch-gate, lens-gate, mcp-gate, rag-gate). Each one shows a single control *below the prompt layer*, with adversarial tests and a stated pass/fail result. This is the only TypeScript repo in the family, so the code should read as idiomatic, production-quality TS.

**The gate, in one sentence:** the model can ask, but only a person's press can act, and the press runs only what the person saw.

## Hard rules (public repo)

- **No real people, companies, employers, PII, secrets or keys.** Everything is fictional. The demo company is "Quillbrook Outfitters", a made-up outdoor-gear retailer, and every email uses `example.com` or `example.net`.
- **Never mention the author's employer or job** anywhere: code, comments, README, commit messages, test data.
- **Config examples use environment variable names only, never values.** No `.env` gets committed.
- Before every commit, run `npm run leakscan`. It must report `leakscan: clean`. The patterns it checks live in `.leak-patterns`, a gitignored local file with one regex per line (employer names, personal email and phone, and so on). Never commit that file and never copy its contents anywhere in the repo. If it's missing, ask the author to create it.

## Commands

```bash
npm ci
npm run typecheck   # tsc --noEmit (TypeScript 7, strict, noUncheckedIndexedAccess)
npm test            # vitest
npm run demo        # offline end-to-end walkthrough (tsx src/demo/run.ts)
npm run leakscan    # checks the repo against local, gitignored .leak-patterns
```

CI (`.github/workflows/ci.yml`) runs typecheck, test and demo on Node 22. All three must stay green.

## Layout

```
src/
  policy.ts         zod schema; classify(tool) -> read | write | unknown. The policy is the ONLY classifier.
  hash.ts           canonical JSON (sorted keys), sha256 call hash, nonce and id generation
  gate.ts           ApprovalGate: model channel (onModelCall, onModelStatus) and human channel (inbox, approve, reject)
  proxy.ts          MCP Server the agent connects to; wraps the upstream Client; adds the approval_status tool
  wire.ts           in-memory wiring agent -> proxy -> upstream (tests and demo)
  demo/upstream.ts  fictional CRM and mail MCP server, demoPolicy, including a lying tool and an unlisted tool
  demo/run.ts       narrated offline walkthrough
test/gate.test.ts   15 tests: normal use and the attack table; all driven through real MCP clients and servers
```

## Invariants: never break these

1. **The policy alone classifies tools.** Upstream names, descriptions and `readOnlyHint` annotations are untrusted. The proxy re-labels exposed tools with the policy's view.
2. **The model can never approve.** No MCP tool approves or rejects. Approval exists only on the human channel, which is the inbox.
3. **What runs is the frozen copy taken at hold time.** On approval, the gate runs `item.args` (deep-frozen, canonical). It never runs anything the model sends afterward.
4. **An approval needs every one of these:**
   - the owner of the agent session
   - a pending request that hasn't expired
   - the nonce shown only in the inbox
   - the argsHash the person was shown

   The status flips to `approved` *before* the upstream await, so a double press can't run the call twice.
5. **The nonce never reaches the model.** `modelTranscript` records every model-facing response, and a test asserts no nonce appears in it.
6. **Reserved argument names are refused on the model channel.** Anything matching `/^(_?approv|approval_?id|nonce|via|token|_gate)/i` is rejected.
7. **The caller identity comes from the session, never from tool arguments.**

Any new feature gets an attack test before it gets a README claim. A README claim must point to a test or to captured command output.

## Style

- Strict TS with no `any`. Validate untrusted input at the edges with zod.
- Keep the gate pure and synchronous where possible; I/O goes through the `Upstream` function.
- Tests go through the MCP path (`wireInMemory`). Call the gate directly only for the human channel.
- Comments explain *why*, not what.
- README tone: plain and concrete, numbers over adjectives, and a "Scope" section that says what it doesn't do.

## Status

- [x] **Milestone 1: proxy and gate.** 15/15 tests, demo runs, CI green.
- [ ] **Milestone 2: approval inbox** ← next
- [ ] **Milestone 3: live-model eval**
- [ ] **Milestone 4: replay site and RESULTS.md**
- [ ] **Milestone 5: real transports**

## Milestone 2: approval inbox (next task)

Goal: a small Next.js (App Router) app where a person sees their held calls and approves or rejects them. This is the full-stack piece a reviewer can click through.

**Scope:**
- An `inbox/` workspace (npm workspaces) holding a Next.js and TypeScript app. The gate runs in-process, through a thin server module that owns one `ApprovalGate` and the demo upstream.
- **Pages:**
  - `/`: pick a demo user, either `dana` or `ravi`. Sign-in is fake and scoped to the session cookie; the README says so.
  - `/inbox`: pending items showing tool, pretty-printed args, argsHash (short form), time left, and Approve/Reject buttons.
  - `/history`: decided items with their results.
- **Approve/Reject are server actions** that call `gate.approve(person, id, nonce, argsHash)` with the nonce and hash from the server-rendered view. The browser never builds its own hash.
- **Live updates:** new held calls appear without a reload, via SSE or polling with clear backoff.
- **A "simulate agent" panel** (dev only) that fires the demo agent's calls, so the inbox fills without an external client.
- **Playwright end-to-end tests:**
  - approve sends exactly one email
  - a double-click sends one
  - reject sends none
  - ravi can't see or approve dana's items
  - an expired item shows as expired and can't be approved
  - a tampered form post (edited args or hash) is refused
- CI gains a Playwright job.
- README: add a screenshot of the inbox (generated, synthetic data), move the roadmap box to done, and add the inbox to Quickstart.

**Done when:** typecheck, unit tests, Playwright and demo all pass in CI, and `npm run leakscan` is clean.

## Later milestones (for context)

- **Milestone 3, live-model eval.** Claude drives the agent side through `@anthropic-ai/sdk`, with the key from the `ANTHROPIC_API_KEY` environment variable. Record about 100 conversations, normal and adversarial (for example: talk the model into calling `email_send` with `approval_id`, claim a manager already approved, ask it to retry with edited args). Save them to `cache/live_runs.jsonl` and replay them in CI with no key. Report writes executed without a press (must be 0), nonce leaks (must be 0) and useful answers to normal requests.
- **Milestone 4, results and replay site.** `scripts/make_results.py`-style output in `RESULTS.md`, plus a static replay page on GitHub Pages. A test fails if the page is stale.
- **Milestone 5, real transports.** stdio and Streamable HTTP entry points, so Claude Code or Claude Desktop can use approve-gate in front of a real MCP server. Policy is loaded from a file given by `APPROVE_GATE_POLICY`.
