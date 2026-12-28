import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./e2e",
  timeout: 45000,
  workers: 1,
  use: {
    baseURL: "http://localhost:3210",
    channel: process.env.PW_CHANNEL || undefined,
    viewport: { width: 1440, height: 960 },
  },
  webServer: {
    command: "node_modules/.bin/next start -H localhost -p 3210",
    url: "http://localhost:3210",
    reuseExistingServer: !process.env.CI,
    timeout: 60000,
  },
});
