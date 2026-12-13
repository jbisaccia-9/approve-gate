# approve-gate

[![ci](https://github.com/jbisaccia-9/approve-gate/actions/workflows/ci.yml/badge.svg)](https://github.com/jbisaccia-9/approve-gate/actions/workflows/ci.yml)

**An MCP proxy that holds every write an agent makes until a person approves
those exact arguments. The gate: the model can ask, but only a person's press
can act, and the press runs only what the person saw.**

Agents are getting write tools fast: send the email, update the record, close
the ticket. The usual control is a line in the system prompt ("always confirm
before sending"), which the model can forget, be talked out of, or satisfy by
asking "ok?" and treating any reply as yes. approve-gate puts the control below
the prompt, in the protocol path:

- **Reads pass.** Tools the policy lists as reads go straight to the upstream server.
- **Writes wait.** Tools the policy lists as writes return a `requestId`, not a result.
  Nothing reaches the upstream server until a person approves.
- **Everything else is refused.** A tool outside the policy never runs, whatever it
  calls itself.
- **An approval is bound to the exact call.** The proxy keeps a frozen copy of the
  arguments when it holds the call. The approval carries the hash the person was
  shown and a nonce only the inbox ever sees, and it runs that frozen copy once.

Part of the *-gate* family: [watch-gate](https://github.com/jbisaccia-9/watch-gate) ·
[lens-gate](https://github.com/jbisaccia-9/lens-gate) ·
[mcp-gate](https://github.com/jbisaccia-9/mcp-gate) ·
[rag-gate](https://github.com/jbisaccia-9/rag-gate).

## What it refuses

Every row is a test in [`test/gate.test.ts`](test/gate.test.ts), driven through
real MCP clients and servers (agent → approve-gate → upstream).

| attack | what happens |
|---|---|
| swap: re-call the tool with an approval id and new arguments | refused before it is held: approval fields can't come from the model |
| swap: approve with a hash for different arguments | refused: arguments differ from what was shown |
| replay: press Approve twice | second press refused; the upstream call happens once |
| another user approves, or reads the status | refused |
| approval without the inbox nonce | refused |
| approval after the time limit | refused: expired |
| a write that calls itself read-only (name, description and `readOnlyHint` all lie) | held, because the policy decides, not the tool |
| a tool outside the policy that claims to be read-only | refused; upstream never called |
| the nonce leaking into the model's context | checked across every response the model received |
| editing the arguments after the call is held | the held copy is frozen; the original runs |

## Quickstart

No API key or account needed. Everything runs offline against a fictional
outdoor-gear retailer, "Quillbrook Outfitters".

```bash
npm ci
npm test          # the attack table above
npm run demo      # one agent session, end to end
```

## Policy

The operator's policy is the only thing that classifies a tool. Upstream
annotations are ignored, and the proxy re-labels every tool it exposes with the
policy's view.

```ts
{
  reads:  ["crm_search", "crm_get_contact"],
  writes: ["email_send", "crm_update_contact", "get_report"],
  ttlSeconds: 900
}
```

## Status and roadmap

- [x] **Proxy and gate.** MCP server in front of any MCP server; reads, holds, refusals,
      approval bound to arguments, single use, owner only, expiry. 15 tests.
- [ ] **Approval inbox.** Next.js app showing each held call with its arguments and
      live updates; Playwright end-to-end tests.
- [ ] **Live-model eval.** Claude driving the agent side, recorded runs replayed in CI.
- [ ] **Replay site.** A static demo on GitHub Pages, rebuilt and checked in CI.
- [ ] **stdio and HTTP transports** for use with real MCP clients.

## Scope

This is a reference design with synthetic data. It does not authenticate the
person in the inbox (a real deployment puts it behind your identity provider),
and it does not persist held calls across restarts.

MIT licensed.
