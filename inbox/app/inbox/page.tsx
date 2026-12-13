import Link from "next/link";
import { redirect } from "next/navigation";
import { ItemCard } from "../components/ItemCard";
import { LiveRefresh } from "../components/LiveRefresh";
import { SimulatePanel } from "../components/SimulatePanel";
import { devToolsEnabled, getState } from "../../lib/hub";
import { currentPerson } from "../../lib/session";

export const dynamic = "force-dynamic";

export default async function InboxPage() {
  const person = await currentPerson();
  if (!person) redirect("/");
  const state = await getState();
  const { gate } = state.hub;
  const items = gate.inbox(person).sort((a, b) => b.createdAt - a.createdAt);
  const recent = gate.history(person).slice(0, 3);
  const version = gate.version(person);
  const serverNow = state.now();

  return (
    <div className="layout">
      <section>
        <div className="title">
          <h1>
            Waiting for you <span className="count" data-testid="pending-count">{items.length}</span>
          </h1>
          <LiveRefresh version={version} />
        </div>
        {items.length === 0 ? (
          <p className="empty" data-testid="empty">
            Nothing is waiting. Writes your agent makes will appear here.
          </p>
        ) : (
          items.map((item) => <ItemCard key={item.id} item={item} serverNow={serverNow} />)
        )}
        {recent.length > 0 && (
          <div className="recent">
            <h2>Just decided</h2>
            <ul>
              {recent.map((h) => (
                <li key={h.id} data-testid="recent-item">
                  <span className={`badge ${h.status}`}>{h.status}</span> <code>{h.tool}</code>{" "}
                  <span className="muted">{h.result?.content.map((c) => c.text).join(" ") ?? ""}</span>
                </li>
              ))}
            </ul>
            <Link href="/history">All history →</Link>
          </div>
        )}
      </section>
      {devToolsEnabled() && <SimulatePanel user={person.user} />}
    </div>
  );
}
