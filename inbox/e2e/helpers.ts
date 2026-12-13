import { expect, type APIRequestContext, type Locator, type Page } from "@playwright/test";

export interface Sent {
  to: string;
  subject: string;
  body: string;
}

export async function reset(request: APIRequestContext): Promise<void> {
  const res = await request.post("/api/dev/reset");
  expect(res.ok()).toBe(true);
}

/** What actually reached the fictional upstream server: the ground truth for every test. */
export async function upstream(request: APIRequestContext): Promise<{ outbox: Sent[]; calls: Array<{ tool: string }> }> {
  const res = await request.get("/api/dev/state");
  expect(res.ok()).toBe(true);
  return (await res.json()) as { outbox: Sent[]; calls: Array<{ tool: string }> };
}

export async function advanceServerClock(request: APIRequestContext, seconds: number): Promise<void> {
  const res = await request.post("/api/dev/clock", { data: { advanceSeconds: seconds } });
  expect(res.ok()).toBe(true);
}

export async function signIn(page: Page, user: "dana" | "ravi"): Promise<void> {
  await page.goto("/");
  await page.getByRole("button", { name: `Sign in as ${user}` }).click();
  await expect(page.getByTestId("signed-in-as")).toHaveText(user);
}

/** Fires one of the demo agent's MCP calls from the simulate panel. */
export async function simulate(page: Page, label: string): Promise<string> {
  const panel = page.getByTestId("simulate-panel");
  const reply = panel.getByTestId("agent-reply");
  const before = (await reply.count()) ? await reply.textContent() : null;
  await panel.getByRole("button", { name: label }).click();
  await expect(reply).not.toHaveText(before ?? "\u0000");
  return (await reply.textContent()) ?? "";
}

export function hidden(card: Locator, name: string): Locator {
  return card.locator(`input[name="${name}"]`);
}

/** Overwrites a hidden form field in the live DOM, as someone editing the page would. */
export async function tamper(card: Locator, name: string, value: string): Promise<void> {
  await hidden(card, name).evaluate((el, v) => {
    (el as HTMLInputElement).value = v;
  }, value);
}
