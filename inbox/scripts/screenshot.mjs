// Regenerates docs/inbox.png from a running inbox (synthetic data only).
//   INBOX_DEV_TOOLS=1 npm run build && INBOX_DEV_TOOLS=1 npm run start   (in one shell)
//   npm run screenshot                                                     (in another)
import { chromium } from "@playwright/test";

const base = process.env.INBOX_URL ?? "http://localhost:3100";
const out = new URL("../../docs/inbox.png", import.meta.url).pathname;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 2 });
await page.request.post(`${base}/api/dev/reset`);
await page.goto(base);
await page.getByRole("button", { name: "Sign in as dana" }).click();

const panel = page.getByTestId("simulate-panel");
for (const label of ["Send an email", "Update a contact", "“Read-only” report"]) {
  await panel.getByRole("button", { name: label }).click();
  await page.waitForLoadState("networkidle");
}
// one refused call, so the panel shows what the agent saw
await panel.getByRole("button", { name: "Smuggle an approval_id" }).click();
await page.getByTestId("held-item").nth(2).waitFor();
await page.waitForLoadState("networkidle");

await page.screenshot({ path: out });
await browser.close();
console.log(`wrote ${out}`);
