import { z } from "zod";
import { devToolsEnabled, getState, resetState } from "../../../../lib/hub";

export const dynamic = "force-dynamic";

// Test hooks for the end-to-end suite. Absent (404) unless dev tools are on.

const notFound = () => new Response("not found", { status: 404 });

/** GET /api/dev/state: what actually reached the fictional upstream server. */
export async function GET(_req: Request, ctx: { params: Promise<{ action: string }> }): Promise<Response> {
  if (!devToolsEnabled()) return notFound();
  const { action } = await ctx.params;
  if (action !== "state") return notFound();
  const { crm } = await getState();
  return Response.json({ outbox: crm.outbox, calls: crm.calls, contacts: crm.contacts.length });
}

const ClockBody = z.object({ advanceSeconds: z.number().int().positive().max(86_400) });

/** POST /api/dev/reset, POST /api/dev/clock {advanceSeconds} */
export async function POST(req: Request, ctx: { params: Promise<{ action: string }> }): Promise<Response> {
  if (!devToolsEnabled()) return notFound();
  const { action } = await ctx.params;
  if (action === "reset") {
    await resetState();
    return Response.json({ ok: true });
  }
  if (action === "clock") {
    const body = ClockBody.safeParse(await req.json().catch(() => null));
    if (!body.success) return Response.json({ error: "advanceSeconds required" }, { status: 400 });
    const state = await getState();
    state.offsetMs += body.data.advanceSeconds * 1000;
    return Response.json({ ok: true, offsetMs: state.offsetMs });
  }
  return notFound();
}
