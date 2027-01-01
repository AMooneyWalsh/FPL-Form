import { defineConfig } from "@playwright/test";

/**
 * Browser tests. They run the built site against league data saved on
 * 1 January 2027, so they give the same answer every time.
 * See docs/test-cases.md for what each one covers.
 */
export default defineConfig({
  testDir: "tests",
  testMatch: "**/*.spec.ts",
  outputDir: ".test-output",
  snapshotPathTemplate: "tests/looks/{arg}{ext}",
  fullyParallel: true,
  workers: process.env.CI ? 4 : 6,
  retries: process.env.CI ? 1 : 0,
  timeout: 20_000,
  expect: { timeout: 5_000 },
  reporter: process.env.CI ? [["line"], ["github"]] : "line",
  use: {
    baseURL: "http://localhost:4173",
    browserName: "chromium",
    viewport: { width: 390, height: 844 },
    timezoneId: "Europe/London",
    locale: "en-GB",
    trace: "off",
    // The same letter shapes on every machine, whatever its font settings.
    launchOptions: { args: ["--font-render-hinting=none", "--disable-lcd-text"] },
  },
  webServer: { command: "npx vite preview --port 4173 --strictPort", url: "http://localhost:4173", reuseExistingServer: !process.env.CI },
});
