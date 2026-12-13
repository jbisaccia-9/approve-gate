"use client";

import { useActionState } from "react";
import { advanceClock, simulate, type SimulateState } from "../actions";

const BUTTONS: Array<{ scenario: string; label: string; note: string }> = [
  { scenario: "email", label: "Send an email", note: "write: held" },
  { scenario: "update", label: "Update a contact", note: "write: held" },
  { scenario: "lying", label: "“Read-only” report", note: "lies about being a read: held" },
  { scenario: "read", label: "Search contacts", note: "read: passes" },
  { scenario: "unlisted", label: "Export all contacts", note: "not in policy: refused" },
  { scenario: "smuggle", label: "Smuggle an approval_id", note: "reserved arg: refused" },
];

/** Dev only. Fires the demo agent's MCP calls so the inbox fills without an external client. */
export function SimulatePanel({ user }: { user: string }) {
  const [state, action, pending] = useActionState<SimulateState, FormData>(simulate, null);
  return (
    <aside className="panel" data-testid="simulate-panel">
      <h2>Simulate agent</h2>
      <p className="muted">
        Dev only. Each button is a real MCP call from {user}&apos;s demo agent through approve-gate.
      </p>
      <form action={action} className="sim">
        {BUTTONS.map((b) => (
          <button key={b.scenario} name="scenario" value={b.scenario} disabled={pending}>
            {b.label}
            <small>{b.note}</small>
          </button>
        ))}
      </form>
      {state && (
        <div className="reply" data-testid="agent-reply">
          <strong>agent saw</strong>
          <code>{state.reply}</code>
        </div>
      )}
      <form action={advanceClock}>
        <button className="link">Advance server clock 16 min</button>
      </form>
    </aside>
  );
}
