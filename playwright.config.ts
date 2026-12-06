import { defineConfig, devices } from "@playwright/test";

const port = 8797;
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "./e2e",
  use: { baseURL, trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `pnpm --filter @mordokan/shared build && pnpm --filter @mordokan/client build && pnpm --filter @mordokan/server exec wrangler dev --local --ip 127.0.0.1 --port ${port} --persist-to .wrangler/e2e`,
    url: baseURL,
    reuseExistingServer: false,
  },
});
