import { describe, expect, it, mock, spyOn } from "bun:test";
import { appWithViewer } from "../../test-fixtures/test-app.ts";

// "Scrape all" on the admin Scrape page: a source that cannot be read says
// why, and no import starts.

const claimAndRun = mock((kind: string) => Promise.resolve(`job-${kind}`));
const refuse = (words: string) => () => Promise.reject(new Error(words));

mock.module("@updatenight/scraper", () => ({
	claimAndRun,
	ingestAllDiscordChannels: refuse("DISCORD_BOT_TOKEN not set"),
	ingestGithubStars: refuse("GitHub stars API error 403"),
	ingestTelegramPosts: () => Promise.resolve(),
}));

const { adminScrape } = await import("./admin-scrape.ts");

const app = appWithViewer("/admin", adminScrape, () => ({
	id: "admin-test-user",
	email: "admin@example.test",
	role: "admin",
}));
const start = (kind: string) =>
	app.request(`/admin/scrape/${kind}-trigger`, { method: "POST" });

describe("the start of an import of a whole source", () => {
	it("says why it did not start", async () => {
		const log = spyOn(console, "error").mockImplementation(() => {
			/* the reason is in the log as well */
		});
		for (const [kind, error] of [
			["github", "GitHub stars API error 403"],
			["discord", "DISCORD_BOT_TOKEN not set"],
		]) {
			const response = await start(kind);
			expect(response.status).toBe(500);
			expect(await response.json()).toEqual({ error });
		}
		expect(claimAndRun).not.toHaveBeenCalled();
		expect(log).toHaveBeenCalledTimes(2);
		log.mockRestore();
	});

	it("gives the job of a source that could be read", async () => {
		const response = await start("telegram");

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ jobId: "job-telegram" });
	});
});
