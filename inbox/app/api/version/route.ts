import { getState } from "../../../lib/hub";
import { currentPerson } from "../../../lib/session";

export const dynamic = "force-dynamic";

/** The live-update poll. Returns a number only, never items or nonces. */
export async function GET(): Promise<Response> {
  const person = await currentPerson();
  if (!person) return Response.json({ error: "not signed in" }, { status: 401 });
  const { hub } = await getState();
  return Response.json({ version: hub.gate.version(person) }, { headers: { "cache-control": "no-store" } });
}
