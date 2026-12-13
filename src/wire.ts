import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { ApprovalGate, type Caller, type GateOptions } from "./gate.js";
import { parsePolicy } from "./policy.js";
import { createProxyServer, upstreamFromClient } from "./proxy.js";

/**
 * One gate in front of one upstream server, with any number of agent
 * sessions connected to it. Each agent gets its own proxy server whose caller
 * is fixed at connect time, so who is asking always comes from the session.
 * Everything is in memory: used by the tests, the demo and the inbox app.
 */
export async function createHub(opts: { upstreamServer: Server; policy: unknown; gateOptions?: GateOptions }) {
  const policy = parsePolicy(opts.policy);

  const [upClientT, upServerT] = InMemoryTransport.createLinkedPair();
  await opts.upstreamServer.connect(upServerT);
  const upstreamClient = new Client({ name: "approve-gate-upstream", version: "0.1.0" });
  await upstreamClient.connect(upClientT);

  const gate = new ApprovalGate(policy, upstreamFromClient(upstreamClient), opts.gateOptions);
  const agents: Client[] = [];

  /** Starts an agent session for `caller` and returns its MCP client. */
  async function connectAgent(caller: Caller): Promise<Client> {
    const proxy = createProxyServer({ policy, gate, upstream: upstreamClient, caller });
    const [agentT, proxyT] = InMemoryTransport.createLinkedPair();
    await proxy.connect(proxyT);
    const agent = new Client({ name: "agent", version: "0.1.0" });
    await agent.connect(agentT);
    agents.push(agent);
    return agent;
  }

  async function close(): Promise<void> {
    for (const a of agents) await a.close();
    await upstreamClient.close();
  }

  return { gate, policy, connectAgent, close };
}

/** One agent session wired agent -> approve-gate -> upstream. */
export async function wireInMemory(opts: {
  upstreamServer: Server;
  policy: unknown;
  caller: Caller;
  gateOptions?: GateOptions;
}) {
  const hub = await createHub(opts);
  const agent = await hub.connectAgent(opts.caller);
  return { agent, gate: hub.gate, policy: hub.policy, close: hub.close };
}
