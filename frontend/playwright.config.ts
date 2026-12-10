import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

/**
 * By default the tests run against the production setup: the static export in
 * out/ (run `npm run build` first, or use `npm run test:e2e`) served by the
 * FastAPI backend on port 8000. Set E2E_DEV=1 to test the Next dev server instead.
 */
const DEV = !!process.env.E2E_DEV;
const PORT = Number(process.env.PORT ?? (DEV ? 3000 : 8000));
const BASE_URL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: BASE_URL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  // Reuses a server that is already running; otherwise starts one.
  webServer: DEV
    ? {
        command: `npm run dev -- --port ${PORT}`,
        url: BASE_URL,
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
      }
    : {
        command: `uv run uvicorn app.main:app --port ${PORT}`,
        cwd: path.resolve(__dirname, "../backend"),
        env: {
          PRELEGAL_STATIC_DIR: path.resolve(__dirname, "out"),
          PRELEGAL_DB_PATH: path.resolve(__dirname, "../backend/data/e2e.db"),
          // The tests mock the assistant's answers; the real LLM is never called.
          OPENROUTER_API_KEY: "",
          OPENAI_API_KEY: "",
        },
        url: `${BASE_URL}/api/health`,
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
      },
});
