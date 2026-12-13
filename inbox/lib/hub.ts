import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { createUpstreamServer, demoPolicy, FakeCrm } from "../../src/demo/upstream.js";
import { createHub } from "../../src/wire.js";
import type { Caller } from "../../src/gate.js";

/**
 * The inbox's one ApprovalGate, in-process, in front of the fictional
 * Quillbrook CRM. Held calls live in memory and vanish on restart (see Scope
 * in the README).
 */

export const USERS = ["dana", "ravi"] as const;
export type DemoUser = (typeof USERS)[number];

type Hub = Awaited<ReturnType<typeof createHub>>;

export interface InboxState {
  hub: Hub;
  crm: FakeCrm;
  /** Dev-only clock skew, so a test can make a request expire without waiting 15 minutes. */
  offsetMs: number;
  /** One demo agent session per user, created on first use. */
  agents: Map<DemoUser, Promise<Client>>;
  now: () => number;
}

// Next.js can load this module more than once (server actions, route handlers
// and pages are separate bundles), so the state hangs off globalThis to make
// sure there is exactly one gate per server process.
const g = globalThis as typeof globalThis & { __approveGateInbox?: Promise<InboxState> };

async function build(): Promise<InboxState> {
  const crm = new FakeCrm();
  const state = { crm, offsetMs: 0, agents: new Map() } as Omit<InboxState, "hub" | "now"> &
    Partial<Pick<InboxState, "hub" | "now">>;
  const now = () => Date.now() + state.offsetMs;
  state.now = now;
  state.hub = await createHub({
    upstreamServer: createUpstreamServer(crm),
    policy: demoPolicy,
    gateOptions: { clock: now },
  });
  return state as InboxState;
}

export function getState(): Promise<InboxState> {
  return (g.__approveGateInbox ??= build());
}

/** Dev only: drop every held call and start a fresh CRM. */
export async function resetState(): Promise<void> {
  const old = g.__approveGateInbox;
  g.__approveGateInbox = build();
  await (await old)?.hub.close();
}

/** The demo agent for `user`. Its caller identity is fixed here, from the session, never from arguments. */
export async function agentFor(user: DemoUser): Promise<Client> {
  const state = await getState();
  let agent = state.agents.get(user);
  if (!agent) {
    const caller: Caller = { user, session: `agent-${user}` };
    agent = state.hub.connectAgent(caller);
    state.agents.set(user, agent);
  }
  return agent;
}

/**
 * The simulate-agent panel and the /api/dev routes exist only in development,
 * or when INBOX_DEV_TOOLS=1 is set explicitly (the end-to-end tests run a
 * production build with it on).
 */
export function devToolsEnabled(): boolean {
  return process.env.NODE_ENV !== "production" || process.env.INBOX_DEV_TOOLS === "1";
}
