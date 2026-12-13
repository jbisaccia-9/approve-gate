"use client";

import { useActionState, useEffect, useState } from "react";
import { decide, type DecisionState } from "../actions";
import type { InboxItem } from "../../../src/gate.js";

function formatLeft(ms: number): string {
  if (ms <= 0) return "expired";
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")} left`;
}

/**
 * One held call. The hidden fields are exactly what the server rendered: the
 * request id, the tool, the args as shown, the hash of those args and the
 * inbox nonce. The server action re-checks all of them, so editing any of
 * them in the browser gets the press refused.
 */
export function ItemCard({ item, serverNow }: { item: InboxItem; serverNow: number }) {
  const [state, action, pending] = useActionState<DecisionState, FormData>(decide, null);
  // Count down from the server's clock, not the browser's: the two can disagree.
  const [left, setLeft] = useState(item.expiresAt - serverNow);
  useEffect(() => {
    setLeft(item.expiresAt - serverNow);
    const started = Date.now();
    const t = setInterval(() => setLeft(item.expiresAt - serverNow - (Date.now() - started)), 1000);
    return () => clearInterval(t);
  }, [item.expiresAt, serverNow]);

  const expired = left <= 0;
  const argsJson = JSON.stringify(item.args);

  return (
    <article className={`card${expired ? " expired" : ""}`} data-testid="held-item" data-request-id={item.id}>
      <header>
        <code className="tool">{item.tool}</code>
        <span className={`ttl${left < 60_000 ? " soon" : ""}`} data-testid="time-left">
          {formatLeft(left)}
        </span>
      </header>
      <pre className="args">{JSON.stringify(item.args, null, 2)}</pre>
      <p className="hash" title={item.argsHash}>
        argsHash <code>{item.argsHash.slice(0, 12)}</code>
      </p>
      <form action={action} className="actions">
        <input type="hidden" name="id" defaultValue={item.id} />
        <input type="hidden" name="tool" defaultValue={item.tool} />
        <input type="hidden" name="nonce" defaultValue={item.nonce} />
        <input type="hidden" name="argsHash" defaultValue={item.argsHash} />
        <input type="hidden" name="argsJson" defaultValue={argsJson} />
        <button name="decision" value="approve" className="approve" disabled={expired}>
          Approve
        </button>
        <button name="decision" value="reject" className="reject" disabled={expired}>
          Reject
        </button>
        {pending && <span className="muted">working…</span>}
      </form>
      {state && (
        <p role="status" className={state.ok ? "ok" : "refused"} data-testid="decision-result">
          {state.message}
        </p>
      )}
    </article>
  );
}
