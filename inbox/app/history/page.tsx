import { redirect } from "next/navigation";
import { getState } from "../../lib/hub";
import { currentPerson } from "../../lib/session";

export const dynamic = "force-dynamic";

export default async function HistoryPage() {
  const person = await currentPerson();
  if (!person) redirect("/");
  const { hub } = await getState();
  const items = hub.gate.history(person);

  return (
    <section>
      <h1>History</h1>
      {items.length === 0 ? (
        <p className="empty">No decisions yet.</p>
      ) : (
        <table className="history">
          <thead>
            <tr>
              <th>status</th>
              <th>tool</th>
              <th>arguments</th>
              <th>argsHash</th>
              <th>decided</th>
              <th>result</th>
            </tr>
          </thead>
          <tbody>
            {items.map((h) => (
              <tr key={h.id} data-testid="history-row" data-request-id={h.id} data-status={h.status}>
                <td>
                  <span className={`badge ${h.status}`}>{h.status}</span>
                </td>
                <td>
                  <code>{h.tool}</code>
                </td>
                <td>
                  <pre className="args small">{JSON.stringify(h.args, null, 2)}</pre>
                </td>
                <td title={h.argsHash}>
                  <code>{h.argsHash.slice(0, 12)}</code>
                </td>
                <td>{h.status === "expired" ? "timed out" : `by ${h.decidedBy ?? "?"}`}</td>
                <td>{h.result?.content.map((c) => c.text).join(" ") ?? "nothing ran"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
