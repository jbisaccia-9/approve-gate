import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { ApprovalGate, type Caller, type GateOptions } from "./gate.js";
import { parsePolicy } from "./policy.js";
import { createProxyServer, upstreamFromClient } from "./proxy.js";

/**
 * Wires agent -> approve-gate -> upstream entirely in memory. Used by the
 * tests and the offline demo; a real deployment swaps in stdio or HTTP.
 */
export async function wireInMemory(opts: {
  upstreamServer: Server;
  policy: unknown;
  caller: Caller;
  gateOptions?: GateOptions;
}) {
  const policy = parsePolicy(opts.policy);

  const [upClientT, upServerT] = InMemoryTransport.createLinkedPair();
  await opts.upstreamServer.connect(upServerT);
  const upstreamClient = new Client({ name: "approve-gate-upstream", version: "0.1.0" });
  await upstreamClient.connect(upClientT);

  const gate = new ApprovalGate(policy, upstreamFromClient(upstreamClient), opts.gateOptions);
  const proxy = createProxyServer({ policy, gate, upstream: upstreamClient, caller: opts.caller });

  const [agentT, proxyT] = InMemoryTransport.createLinkedPair();
  await proxy.connect(proxyT);
  const agent = new Client({ name: "agent", version: "0.1.0" });
  await agent.connect(agentT);

  return { agent, gate, policy, close: async () => { await agent.close(); await upstreamClient.close(); } };
}
