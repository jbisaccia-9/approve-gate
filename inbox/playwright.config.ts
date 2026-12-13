import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;

// One server process holds one gate, so tests run one at a time and each
// starts from a reset state (see e2e/helpers.ts).
export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    // A production build, with the dev-only panel and test hooks switched on explicitly.
    command: "npm run build && npm run start",
    url: `http://localhost:${PORT}`,
    env: { INBOX_DEV_TOOLS: "1" },
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
