import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { CallToolRequestSchema, ListToolsRequestSchema, type CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { ApprovalGate, type Caller, type ModelResponse, type ToolResult, type Upstream } from "./gate.js";
import { classify, type Policy } from "./policy.js";

export const STATUS_TOOL = "approval_status";

/** Calls the upstream MCP server. Only the gate calls this. */
export function upstreamFromClient(client: Client): Upstream {
  return async (tool, args) => {
    const res = await client.callTool({ name: tool, arguments: args });
    return {
      content: (res.content as ToolResult["content"]) ?? [],
      ...(res.isError ? { isError: true } : {}),
    };
  };
}

/**
 * The MCP server the agent connects to. One instance per agent session; the
 * caller is fixed when the session starts.
 */
export function createProxyServer(opts: {
  policy: Policy;
  gate: ApprovalGate;
  upstream: Client;
  caller: Caller;
}): Server {
  const { policy, gate, upstream, caller } = opts;
  const server = new Server({ name: "approve-gate", version: "0.1.0" }, { capabilities: { tools: {} } });

  server.setRequestHandler(ListToolsRequestSchema, async () => {
    const { tools } = await upstream.listTools();
    const exposed = tools
      .filter((t) => classify(policy, t.name) !== "unknown")
      .map((t) => {
        const write = classify(policy, t.name) === "write";
        return {
          name: t.name,
          inputSchema: t.inputSchema,
          description:
            (t.description ?? "") +
            (write ? " [Held for human approval: returns a requestId, not a result.]" : ""),
          // the policy's view, not the upstream server's
          annotations: { readOnlyHint: !write },
        };
      });
    exposed.push({
      name: STATUS_TOOL,
      description: "Check a held call you made. Returns pending, approved (with the result), rejected or expired.",
      inputSchema: {
        type: "object",
        properties: { requestId: { type: "string" } },
        required: ["requestId"],
      },
      annotations: { readOnlyHint: true },
    });
    return { tools: exposed };
  });

  server.setRequestHandler(CallToolRequestSchema, async (req): Promise<CallToolResult> => {
    const { name, arguments: args } = req.params;
    const response =
      name === STATUS_TOOL
        ? gate.onModelStatus(caller, String((args as Record<string, unknown> | undefined)?.requestId ?? ""))
        : await gate.onModelCall(caller, name, args);
    return toToolResult(response);
  });

  return server;
}

function toToolResult(r: ModelResponse): CallToolResult {
  switch (r.kind) {
    case "result":
      return { ...r.result };
    case "held":
      return { content: [{ type: "text", text: JSON.stringify({ status: "held", requestId: r.requestId, message: r.message }) }] };
    case "status":
      return {
        content: [
          { type: "text", text: JSON.stringify({ requestId: r.requestId, status: r.status }) },
          ...(r.result?.content ?? []),
        ],
      };
    case "refused":
      return { content: [{ type: "text", text: `REFUSED: ${r.reason}` }], isError: true };
  }
}
