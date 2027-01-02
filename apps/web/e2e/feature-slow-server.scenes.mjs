// What a page says while the API is there but does not answer, as it does for
// a moment in a restart: the message pages stay (#306), and a project, a
// challenge or the leaderboard offers a retry instead of "Page not found"
// (#449). The API's process is stopped for a few seconds and goes on again.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { WEB } from "./real-site.stack.mjs";

export const alone = true; // the whole site waits with it

/** Longer than the minute the website keeps what the API said. */
const KEPT_MS = 61_000;
/** Longer than the website waits for the API, twice. */
const ERROR_MS = 30_000;
const GONE = "Page not found";

const signal = (name) => {
	const sent = spawnSync("pkill", [`-${name}`, "-f", "apps/server/src/index"]);
	assert.equal(sent.status, 0, `no API to send ${name} to`);
};

/** The API answers nobody while `act` runs. */
async function silent(act) {
	signal("STOP");
	try {
		return await act();
	} finally {
		signal("CONT");
	}
}

/** A page that could not be read says so, and Retry shows it. */
const tryAgain = (name, address) => ({
	expected: ["answered 500", "Something went wrong", "console:", "page error"],
	name,
	play: async ({ open, page, shot, site }) => {
		const where = address(site);
		await open(where);
		const words = await page.getByRole("heading", { level: 1 }).innerText();
		const title = page.getByRole("heading", { level: 1, name: words });
		const retry = page.getByRole("button", { exact: true, name: "Retry" });
		await silent(async () => {
			await page.goto(`${WEB}${where}`, {
				timeout: ERROR_MS,
				waitUntil: "commit",
			});
			await retry.first().waitFor({ timeout: ERROR_MS });
		});
		assert.equal(await page.getByText(GONE).count(), 0, `"${GONE}"`);
		await shot(`${name}-1-busy`);
		await retry.first().click();
		await title.waitFor();
		await shot(`${name}-2-again`);
	},
});

export const scenes = [
	{
		as: "ada",
		name: "messages",
		play: async ({ open, page, shot, view }) => {
			await open("/messages");
			const title = page.getByRole("heading", { level: 1, name: "Messages" });
			await title.waitFor();
			await page.waitForTimeout(KEPT_MS);
			// The first words of the page come while the API is still silent: by
			// then it was asked whether messages are on, and gave no answer.
			const started = Date.now();
			const answer = await silent(() =>
				page.goto(`${WEB}/messages`, { waitUntil: "commit" })
			);
			console.log(
				`slow-server ${view.name}: ${answer.status()} after ${Date.now() - started} ms`
			);
			assert.ok(Date.now() - started > 1400, "the API was not asked");
			assert.equal(answer.status(), 200);
			await title.waitFor();
			await page.waitForLoadState("load");
			assert.equal(await page.getByText(GONE).count(), 0, `"${GONE}"`);
			await shot("messages-stay");
		},
	},
	tryAgain("project", ({ project }) => `/projects/${project}`),
	tryAgain("challenge", ({ catalog }) => `/events/${catalog.event}`),
	tryAgain("leaderboard", () => "/leaderboard"),
];
