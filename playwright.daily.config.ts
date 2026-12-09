import { defineConfig } from "@playwright/test";
import showcase from "./playwright.showcase.config";

// Daily use videos for the social networks (scripts/daily-video.sh): the specs of tests/showcase/daily, with mock data.
// They run on a production build: in the dev build, a mouse move during a card drag takes about 300 ms, and the drag
// looks slow and jerky on the video.
const BASE_URL = "http://localhost:1431";
const BUILD = "test-results/daily-build";

export default defineConfig({
  ...showcase,
  testDir: "tests/showcase/daily",
  testIgnore: [],
  outputDir: "test-results/daily",
  use: { ...showcase.use, baseURL: BASE_URL },
  webServer: {
    command: `node_modules/.bin/vite build --outDir ${BUILD} --emptyOutDir && node_modules/.bin/vite preview --outDir ${BUILD} --port 1431 --strictPort`,
    url: BASE_URL,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
