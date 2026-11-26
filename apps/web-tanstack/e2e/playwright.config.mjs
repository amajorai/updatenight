import { defineConfig } from "playwright/test";

export default defineConfig({
	testDir: ".",
	testMatch: "*.spec.mjs",
	fullyParallel: false,
	workers: 1,
	reporter: "list",
	outputDir: ".playwright-results",
	timeout: 45_000,
	use: {
		baseURL: "http://127.0.0.1:3101",
		browserName: "chromium",
		headless: true,
		viewport: { width: 1440, height: 1000 },
	},
});
