import { defineConfig } from "@playwright/test";

/** The checks that run against the real site every morning (.github/workflows/live-check.yml). Only looks, never changes anything. */
export default defineConfig({
  testDir: "tests-live",
  outputDir: ".test-output",
  workers: 2,
  retries: 2,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [["line"], ["github"]] : "line",
  use: { baseURL: "https://draftyinhere.com", viewport: { width: 390, height: 844 }, timezoneId: "Europe/London", locale: "en-GB", trace: "off" },
});
