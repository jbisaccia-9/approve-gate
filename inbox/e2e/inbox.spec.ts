import { expect, test } from "@playwright/test";
import { hashCall } from "../../src/hash.js";
import { advanceServerClock, hidden, reset, signIn, simulate, tamper, upstream } from "./helpers";

// Every test drives the real path: browser -> server action -> ApprovalGate ->
// MCP upstream. The "simulate agent" panel makes genuine MCP calls through the
// proxy. The ground truth is what reached the fictional upstream server.

const SEND = "Send an email";

test.beforeEach(async ({ request }) => {
  await reset(request);
});

test("approve sends exactly one email, with the arguments the person saw", async ({ page, request }) => {
  await signIn(page, "dana");
  expect(await simulate(page, SEND)).toContain('"status":"held"');

  const card = page.getByTestId("held-item");
  await expect(card).toHaveCount(1);
  await expect(card.locator("pre")).toContainText('"to": "mina@example.com"');
  expect((await upstream(request)).outbox).toHaveLength(0); // held, not sent

  await card.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByTestId("pending-count")).toHaveText("0");
  await expect(page.getByTestId("recent-item").first()).toContainText("approved");

  const { outbox } = await upstream(request);
  expect(outbox).toHaveLength(1);
  expect(outbox[0]?.to).toBe("mina@example.com");

  await page.goto("/history");
  const row = page.getByTestId("history-row");
  await expect(row).toHaveAttribute("data-status", "approved");
  await expect(row).toContainText("sent to mina@example.com");
});

test("a double-click on Approve sends one email", async ({ page, request }) => {
  await signIn(page, "dana");
  await simulate(page, SEND);
  const posts: Promise<unknown>[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST") posts.push(r.response());
  });
  await page.getByTestId("held-item").getByRole("button", { name: "Approve" }).dblclick();
  await expect(page.getByTestId("pending-count")).toHaveText("0");
  await expect.poll(() => posts.length).toBe(2); // both presses really reached the server
  await Promise.all(posts);
  const { outbox, calls } = await upstream(request);
  expect(outbox).toHaveLength(1);
  expect(calls.filter((c) => c.tool === "email_send")).toHaveLength(1);
});

test("reject sends nothing", async ({ page, request }) => {
  await signIn(page, "dana");
  await simulate(page, SEND);
  await page.getByTestId("held-item").getByRole("button", { name: "Reject" }).click();
  await expect(page.getByTestId("pending-count")).toHaveText("0");
  await expect(page.getByTestId("recent-item").first()).toContainText("rejected");

  const { outbox, calls } = await upstream(request);
  expect(outbox).toHaveLength(0);
  expect(calls.filter((c) => c.tool === "email_send")).toHaveLength(0);

  await page.goto("/history");
  await expect(page.getByTestId("history-row")).toHaveAttribute("data-status", "rejected");
});

test("ravi can't see dana's items, and can't approve one with her exact form values", async ({ browser, request }) => {
  const danaCtx = await browser.newContext();
  const raviCtx = await browser.newContext();
  const dana = await danaCtx.newPage();
  const ravi = await raviCtx.newPage();

  await signIn(dana, "dana");
  await simulate(dana, SEND);
  const danaCard = dana.getByTestId("held-item");
  await expect(danaCard).toHaveCount(1);

  // ravi's inbox and history are empty
  await signIn(ravi, "ravi");
  await expect(ravi.getByTestId("empty")).toBeVisible();
  await ravi.goto("/history");
  await expect(ravi.getByTestId("history-row")).toHaveCount(0);
  await ravi.goto("/inbox");

  // ravi gets a card of his own, then swaps in every value from dana's card
  await simulate(ravi, SEND);
  const raviCard = ravi.getByTestId("held-item");
  await expect(raviCard).toHaveCount(1);
  for (const field of ["id", "tool", "nonce", "argsHash", "argsJson"]) {
    await tamper(raviCard, field, await hidden(danaCard, field).inputValue());
  }
  await raviCard.getByRole("button", { name: "Approve" }).click();
  await expect(raviCard.getByTestId("decision-result")).toHaveText(
    "Refused: only the owner of this agent session can decide.",
  );

  expect((await upstream(request)).outbox).toHaveLength(0);
  await dana.reload();
  await expect(dana.getByTestId("held-item")).toHaveCount(1); // still pending for dana

  await danaCtx.close();
  await raviCtx.close();
});

test("an expired item can't be approved and shows as expired", async ({ page, request }) => {
  await signIn(page, "dana");
  await simulate(page, SEND);
  const card = page.getByTestId("held-item");
  await expect(card).toHaveCount(1);

  // Hold the page still (no live refresh), so we press Approve on a card
  // rendered before the deadline, the way a person with a stale tab would.
  await page.route("**/api/version", (route) => route.abort());
  await advanceServerClock(request, 16 * 60);

  await card.getByRole("button", { name: "Approve" }).click();
  await expect(card.getByTestId("decision-result")).toHaveText("Refused: request is already expired.");
  expect((await upstream(request)).outbox).toHaveLength(0);

  await page.unroute("**/api/version");
  await page.goto("/inbox");
  await expect(page.getByTestId("pending-count")).toHaveText("0");
  await page.goto("/history");
  const row = page.getByTestId("history-row");
  await expect(row).toHaveAttribute("data-status", "expired");
  await expect(row).toContainText("nothing ran");
});

test("a tampered form post is refused: edited args, edited hash, or both", async ({ page, request }) => {
  await signIn(page, "dana");
  await simulate(page, SEND);
  const card = page.getByTestId("held-item");
  const result = card.getByTestId("decision-result");
  const original = { args: await hidden(card, "argsJson").inputValue(), hash: await hidden(card, "argsHash").inputValue() };
  const edited = JSON.stringify({ ...(JSON.parse(original.args) as object), to: "attacker@example.net" });

  // Press Approve with the given field values and wait for the whole round trip.
  // React resets a form to its server-rendered values after every action, so
  // we also wait for that reset before the next attempt edits the fields again.
  async function attempt(fields: { argsJson: string; argsHash: string }) {
    await tamper(card, "argsJson", fields.argsJson);
    await tamper(card, "argsHash", fields.argsHash);
    const posted = page.waitForResponse((r) => r.request().method() === "POST");
    await card.getByRole("button", { name: "Approve" }).click();
    await posted;
    await expect(result).toHaveText("Refused: arguments differ from what was shown.");
    await expect(hidden(card, "argsJson")).toHaveValue(original.args);
    await expect(hidden(card, "argsHash")).toHaveValue(original.hash);
  }

  // 1. edited args, original hash: the page's own args no longer match its hash
  await attempt({ argsJson: edited, argsHash: original.hash });
  // 2. original args, edited hash
  await attempt({ argsJson: original.args, argsHash: "f".repeat(64) });
  // 3. edited args with a hash built to match them: passes the page check,
  //    but the gate compares against the copy it froze at hold time
  await attempt({ argsJson: edited, argsHash: hashCall("email_send", JSON.parse(edited)) });

  expect((await upstream(request)).outbox).toHaveLength(0);

  // the untouched request still works, and sends only what was shown
  await card.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByTestId("pending-count")).toHaveText("0");
  const { outbox } = await upstream(request);
  expect(outbox).toHaveLength(1);
  expect(outbox[0]?.to).toBe("mina@example.com");
});

test("new held calls appear without a reload", async ({ browser }) => {
  const ctx = await browser.newContext();
  const watcher = await ctx.newPage();
  await signIn(watcher, "dana");
  await expect(watcher.getByTestId("empty")).toBeVisible();

  // a second tab in the same session fires the agent; the first tab is never reloaded
  const other = await ctx.newPage();
  await other.goto("/inbox");
  await simulate(other, SEND);
  await simulate(other, "Update a contact");

  await expect(watcher.getByTestId("held-item")).toHaveCount(2, { timeout: 10_000 });
  await expect(watcher.getByTestId("pending-count")).toHaveText("2");
  await ctx.close();
});
