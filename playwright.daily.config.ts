import { defineConfig } from "@playwright/test";
import showcase from "./playwright.showcase.config";

// Daily use videos for the social networks (scripts/daily-video.sh): the specs of tests/showcase/daily, with mock data.
export default defineConfig({ ...showcase, testDir: "tests/showcase/daily", testIgnore: [], outputDir: "test-results/daily" });
