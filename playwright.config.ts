import { defineConfig, devices } from "@playwright/test";

const port = Number(process.env.E2E_PORT || 3100);
const externalBaseURL = process.env.E2E_BASE_URL;
const baseURL = externalBaseURL || `http://localhost:${port}`;

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL,
    trace: "on-first-retry",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: externalBaseURL
    ? undefined
    : {
        command: "node backend/server.js",
        url: `${baseURL}/api/health`,
        env: { PORT: String(port) },
        reuseExistingServer: !process.env.CI,
        timeout: 30_000,
      },
});
