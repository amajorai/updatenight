// The daily domain rating (#252): the admin page without scores, with one and
// with more than a week of them, the real daily job behind it, the mail about
// an all-time high, days on which the source fails, and who may not look.
// Every score is stored by the job itself; between two days the stored days
// move one back. The feature is on only on servers of its own
// (feature-domain-rating.server.mjs), whose answer the page gets here.

import assert from "node:assert/strict";
import path from "node:path";
import { DOMAIN, says, source } from "./feature-domain-rating.outside.mjs";
import {
	begin,
	dayBack,
	HIGH_SUBJECT,
	highMails,
	job,
	KEY,
	newDay,
	own,
	PAGE,
	SITE_HOST,
	scores,
	startServers,
	switchTo,
} from "./feature-domain-rating.steps.mjs";
import { output, REPO, WEB } from "./real-site.stack.mjs";

export const prepare = startServers;

/** The least contrast of WCAG AA: of small text, and of a line in a chart. */
const TEXT_CONTRAST = 4.5;
const LINE_CONTRAST = 3;
/** Nine days; on the fifth one the source is down. */
const DAYS = [4.2, 4.2, 3.9, 4.05, null, 4.2, 4.67, 4.67, 4.5];
const NOT_ASKED = "No scores yet. The first one is stored after";
const ONE_SCORE = "One score so far. The chart starts with the second.";
const MAIL_ON = "The team gets an email when a score beats the all-time high.";
const MAIL_OFF = "The email about a new all-time high is off on this server.";

const sees = (page, text) => page.getByText(text).first().waitFor();
const seesNo = async (page, text) =>
	assert.equal(await page.getByText(text).count(), 0, `the page says ${text}`);

/** One of the two figures with its note, as a person reads it. */
async function seesFigure(page, label, score, note) {
	const box = page.getByText(label, { exact: true }).locator("..");
	const text = (await box.innerText()).replace(/\s+/g, " ");
	assert.equal(
		text.replace(/ ?of 10$/, " of 10"),
		`${label} ${note} ${score} of 10`
	);
}

/** Runs in the page: the parts of the chart, and what covers what. */
function readChart() {
	const chart = document.querySelector("figure [data-slot=chart]");
	const frame = chart.getBoundingClientRect();
	const context = document.createElement("canvas").getContext("2d", {
		willReadFrequently: true,
	});
	const paint = (color) => {
		context.fillStyle = color;
		context.fillRect(0, 0, 1, 1);
		const parts = [...context.getImageData(0, 0, 1, 1).data]
			.slice(0, 3)
			.map((part) => part / 255)
			.map((part) =>
				part <= 0.040_45 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4
			);
		return 0.2126 * parts[0] + 0.7152 * parts[1] + 0.0722 * parts[2];
	};
	const behind = [];
	for (let at = chart; at; at = at.parentElement) {
		behind.unshift(getComputedStyle(at).backgroundColor);
	}
	const contrast = (color) => {
		const ground = ["#fff", ...behind].map(paint).at(-1);
		const ink = paint(color);
		return (Math.max(ground, ink) + 0.05) / (Math.min(ground, ink) + 0.05);
	};
	const labels = (axis) =>
		[
			...chart.querySelectorAll(
				`.recharts-${axis}-tick-labels .recharts-cartesian-axis-tick-value`
			),
		].map((label) => {
			const { bottom, left, right, top } = label.getBoundingClientRect();
			return {
				bottom,
				contrast: contrast(getComputedStyle(label).fill),
				inside:
					left >= frame.left - 2 &&
					right <= frame.right + 2 &&
					top >= frame.top - 2 &&
					bottom <= frame.bottom + 2,
				left,
				right,
				text: label.textContent,
				top,
			};
		});
	return {
		days: labels("xAxis").sort((a, b) => a.left - b.left),
		dots: chart.querySelectorAll(".recharts-line-dot").length,
		height: frame.height,
		line: contrast(
			getComputedStyle(chart.querySelector(".recharts-line-curve")).stroke
		),
		scale: labels("yAxis").sort((a, b) => a.top - b.top),
		// The grey text of the page, on panels of the same colour.
		small: [...document.querySelectorAll("figcaption, span")]
			.filter(
				(element) =>
					element.matches("figcaption") ||
					/^(of 10$|Measured |First reached )/.test(element.textContent)
			)
			.map((element) => ({
				contrast: contrast(getComputedStyle(element).color),
				text: element.textContent,
			})),
		width: frame.width,
	};
}

/** The chart can be read: whole, nothing on top of each other, clear text. */
async function checkChart(page, view, points) {
	const chart = page.getByRole("img", { name: "Domain rating chart." });
	await chart.locator(".recharts-line-curve").waitFor();
	// In the middle, clear of the bar at the bottom of a phone.
	await chart.evaluate((element) =>
		element.scrollIntoView({ block: "center" })
	);
	const { days, dots, height, line, scale, small, width } =
		await page.evaluate(readChart);
	assert.equal(dots, points);
	assert.ok(height > 200 && width > 250, `the chart is ${width} x ${height}`);
	assert.ok(days.length > 1, "fewer than two days are named");
	assert.ok(scale.length > 1, "fewer than two scores are named");
	for (const label of [...days, ...scale]) {
		assert.ok(label.inside, `"${label.text}" is outside the chart`);
	}
	for (const [nr, day] of days.slice(1).entries()) {
		assert.ok(days[nr].right < day.left, `"${day.text}" is on the day before`);
	}
	for (const [nr, score] of scale.slice(1).entries()) {
		assert.ok(scale[nr].bottom <= score.top + 2, `"${score.text}" is covered`);
	}
	console.log(
		`domain-rating ${view.name}: contrast of the labels ${days[0].contrast.toFixed(2)}, of the line ${line.toFixed(2)}, of the grey text ${small.map((text) => text.contrast.toFixed(2)).join(" ")}`
	);
	// The caption, and the note and the "of 10" of both figures.
	assert.equal(small.length, 5);
	for (const { contrast, text } of [...days, ...scale, ...small]) {
		assert.ok(
			contrast >= TEXT_CONTRAST,
			`"${text}" has a contrast of ${contrast.toFixed(2)}`
		);
	}
	assert.ok(
		line >= LINE_CONTRAST,
		`the line has a contrast of ${line.toFixed(2)}`
	);
}

/** The way an admin gets to the page: the menu, or More on a phone. */
async function throughMenu(page, view) {
	if (view.width < 500) {
		await page
			.getByRole("navigation", { name: "Admin sections" })
			.getByRole("button", { exact: true, name: "More" })
			.tap();
		await page
			.getByRole("navigation", { name: "More admin sections" })
			.getByRole("link", { exact: true, name: "Domain rating" })
			.tap();
	} else {
		await page
			.getByRole("navigation", { exact: true, name: "Admin" })
			.getByRole("link", { exact: true, name: "Domain rating" })
			.click();
	}
	await page.waitForURL((url) => url.pathname === PAGE);
}

const admin = { as: "root", context: { serviceWorkers: "block" } };

export const scenes = [
	{
		...admin,
		name: "switched-off",
		play: async ({ open, page, shot }) => {
			// The site itself runs on localhost, which nobody can score.
			await open(PAGE);
			await sees(page, "is not a public domain, so there is nothing to score");
			await shot("1-off-no-public-domain", { fullPage: true });
			await begin(page);
			await switchTo({ OPEN_PAGE_RANK_API_KEY: "" });
			assert.equal(await job(), "off");
			await open(PAGE);
			await sees(page, "Not set up. Set OPEN_PAGE_RANK_API_KEY on the server");
			await seesNo(page, "Current score");
			assert.equal(source.asked.length, 0);
			assert.deepEqual(scores(), []);
			await shot("1-off-no-key", { fullPage: true });
		},
	},
	{
		...admin,
		name: "no-scores",
		play: async ({ open, page, shot }) => {
			await begin(page);
			await open(PAGE);
			await sees(page, NOT_ASKED);
			await sees(page, `The score of ${DOMAIN}, checked once a day.`);
			await seesNo(page, "Current score");
			assert.equal(source.asked.length, 0, "opening the page asks the source");
			await shot("2-no-scores", { fullPage: true });
			source.answer = says.noScore;
			assert.equal(await job(), "no_score");
			await page.reload();
			await sees(page, "The source has no score for this domain yet.");
			await seesNo(page, "Current score");
			assert.deepEqual(scores(), []);
			await shot("2-not-known-yet", { fullPage: true });
		},
	},
	{
		...admin,
		name: "one-score",
		play: async ({ open, page, shot }) => {
			const from = await begin(page);
			source.answer = says.score(4.2);
			const both = await Promise.all([job(), job()]);
			assert.deepEqual(both.sort(), ["already", "stored"]);
			// The same day again, also with another score and when asked by hand.
			source.answer = says.score(9);
			assert.equal(await job(), "already");
			assert.equal(await job(true), "already");
			assert.deepEqual(scores(), [4.2]);
			assert.equal(source.asked.length, 1);
			assert.equal(highMails(from).length, 0, "the first score sent a mail");
			await open(PAGE);
			for (let look = 0; look < 2; look += 1) {
				await sees(page, ONE_SCORE);
				await seesFigure(page, "Current score", "4.2", "Measured 1 Dec 2026");
				await seesFigure(
					page,
					"All-time high",
					"4.2",
					`First reached ${dayBack(0)}`
				);
				await seesNo(page, "No score was stored");
				await page.reload();
			}
			await sees(page, ONE_SCORE);
			await shot("3-one-score", { fullPage: true });
		},
	},
	{
		...admin,
		name: "week",
		play: async ({ open, page, shot, view }) => {
			const from = await begin(page);
			const said = [];
			for (const score of DAYS) {
				said.push(await newDay(score ?? says.down));
			}
			assert.deepEqual(
				said,
				DAYS.map((score, nr) => {
					const stored = nr === 6 ? "stored, mailed" : "stored";
					return score === null ? "failed" : stored;
				})
			);
			const stored = DAYS.filter((score) => score !== null);
			assert.deepEqual(scores(), stored);
			assert.equal(highMails(from).length, 1);
			assert.equal(source.asked.length, DAYS.length);
			assert.deepEqual(source.asked[0], {
				address:
					"POST https://openpagerank.keywordseverywhere.com/v1/domains/bulk",
				authorization: `Bearer ${KEY}`,
				body: { domains: [DOMAIN], include_history: false },
			});

			await open("/admin");
			await throughMenu(page, view);
			const caption = `4.2 on ${dayBack(8)}, 4.5 on ${dayBack(0)}.`;
			await sees(page, caption);
			await seesFigure(page, "Current score", "4.5", "Measured 1 Dec 2026");
			await seesFigure(
				page,
				"All-time high",
				"4.67",
				`First reached ${dayBack(2)}`
			);
			await sees(page, MAIL_ON);
			await shot("4-week", { fullPage: true });
			await checkChart(page, view, stored.length);
			await shot("4-week-chart");

			// Over the first day of the high; the failed day has no dot.
			const dot = await page.locator(".recharts-line-dot").nth(5).boundingBox();
			const [x, y] = [dot.x + dot.width / 2, dot.y + dot.height / 2];
			await page.mouse.move(x - 3, y);
			await page.mouse.move(x, y, { steps: 3 });
			const tip = page
				.locator(".recharts-tooltip-wrapper")
				.filter({ hasText: dayBack(2) });
			await tip.waitFor();
			assert.ok((await tip.innerText()).includes("4.67"));
			await shot("4-week-one-day");
			await page.reload();
			await sees(page, caption);
		},
	},
	{
		...admin,
		name: "high-mail",
		play: async ({ open, page, shot }) => {
			const from = await begin(page);
			assert.equal(await newDay(3.1), "stored");
			await switchTo({ DOMAIN_RATING_EMAIL_ENABLED: "" });
			assert.equal(await newDay(3.3), "stored", "a mail while it is off");
			await open(PAGE);
			await sees(page, MAIL_OFF);
			// Under the chart, so below the edge of the first screen.
			await page
				.getByText(MAIL_OFF)
				.evaluate((element) => element.scrollIntoView({ block: "center" }));
			await shot("5-mail-off");

			// The mail service refuses the mail once; the next run sends it.
			await switchTo({
				DOMAIN_RATING_EMAIL_ENABLED: "true",
				MAIL_REFUSED: "1",
			});
			assert.equal(await newDay(3.6), "stored");
			assert.equal(highMails(from).length, 0);
			await switchTo({ MAIL_REFUSED: "" });
			assert.equal(await job(), "already, mailed");
			assert.equal(await job(), "already");
			assert.equal(await newDay(3.6), "stored", "an equal score sent a mail");
			assert.equal(await newDay(3.2), "stored", "a lower score sent a mail");
			const mails = highMails(from);
			assert.equal(mails.length, 1);
			const [mail] = mails;
			assert.equal(mail.subject, `${HIGH_SUBJECT}3.6`);
			const words = `${DOMAIN} now scores 3.6 out of 10. The highest score before was 3.3.`;
			assert.ok(mail.text.includes(words), mail.text);
			assert.ok(mail.text.includes(`https://${SITE_HOST}${PAGE}`), mail.text);

			await page.reload();
			await seesFigure(page, "Current score", "3.2", "Measured 1 Dec 2026");
			await seesFigure(
				page,
				"All-time high",
				"3.6",
				`First reached ${dayBack(2)}`
			);
			await shot("5-after-the-high", { fullPage: true });
			// The pictures of the mail are on the made-up site; they are ours.
			await page.route(
				(url) => url.hostname === SITE_HOST,
				(route) =>
					route
						.fulfill({
							path: path.join(
								REPO,
								"apps/web/public",
								new URL(route.request().url()).pathname
							),
						})
						.catch(() => route.abort())
			);
			await page.setContent(mail.html);
			await sees(page, words);
			await shot("5-mail", { fullPage: true });
		},
	},
	{
		...admin,
		name: "service-down",
		play: async ({ open, page, shot }) => {
			await begin(page);
			await newDay(5.1);
			await newDay(5.4);
			assert.equal(await newDay(says.down), "failed");
			// Later runs of the day leave the source alone, as it may be busy.
			assert.equal(await job(), "already");
			assert.equal(source.asked.length, 3);
			const ways = [
				[says.down, "failed", "The source gave no usable answer."],
				[says.otherShape, "failed", "The source gave no usable answer."],
				[says.keyRefused, "key_refused", "The source refused the key."],
				[says.addressRefused, "address_refused", "refused the server's IP"],
				[
					says.tooMany,
					"rate_limited",
					"The source's request limit was reached.",
				],
			];
			for (const [nr, [answer, outcome, reason]] of ways.entries()) {
				source.answer = answer;
				assert.equal(await job(true), outcome);
				assert.deepEqual(scores(), [5.1, 5.4]);
				await open(PAGE);
				await sees(page, `No score was stored on ${dayBack(0)}.`);
				await sees(page, reason);
				await seesFigure(page, "Current score", "5.4", "Measured 1 Dec 2026");
				await sees(page, `5.1 on ${dayBack(2)}, 5.4 on ${dayBack(1)}.`);
				if (nr !== 1) {
					await shot(`6-${nr}-${outcome}`, { fullPage: true });
				}
			}
			source.answer = says.score(5.5);
			assert.equal(await job(true), "stored, mailed");
			await page.reload();
			await seesFigure(page, "Current score", "5.5", "Measured 1 Dec 2026");
			await seesNo(page, "No score was stored");
			assert.deepEqual(scores(), [5.1, 5.4, 5.5]);
			const printed = output["domain-rating"].join("\n");
			assert.ok(!printed.includes(KEY), "the key is in the server's log");
		},
	},
	{
		as: "bo",
		context: { serviceWorkers: "block" },
		name: "not-an-admin",
		play: async ({ open, page, shot, site }) => {
			await begin(page);
			await newDay(6.1);
			await newDay(6.4);
			await open(PAGE);
			await sees(page, "Admin access required");
			await seesNo(page, "Current score");
			const html = await page.content();
			assert.ok(!html.includes(DOMAIN), "the page holds the numbers");
			await shot("7-not-an-admin");

			const read = (person) =>
				own("/api/admin/domain-rating", {
					headers: {
						Cookie: [...(person?.cookies ?? [])]
							.map(([name, value]) => `${name}=${value}`)
							.join("; "),
						Origin: WEB,
					},
				});
			assert.equal((await read(null)).status, 401);
			const refused = await read(site.people.bo);
			assert.equal(refused.status, 403);
			assert.ok(!(await refused.text()).includes(DOMAIN));
			const answer = await read(site.people.root);
			assert.equal(answer.status, 200);
			assert.equal((await answer.json()).history.length, 2);
			// Nor can anybody start the job without the secret of the server.
			for (const headers of [{}, { "x-cron-secret": "a wrong one" }]) {
				const cron = await own("/api/cron/domain-rating?again=1", {
					headers,
					method: "POST",
				});
				assert.equal(cron.status, 401);
			}
			assert.equal(source.asked.length, 2);
		},
	},
	{
		name: "signed-out",
		play: async ({ open, page, shot }) => {
			await open(PAGE);
			await page.waitForURL((url) => url.pathname === "/login");
			await shot("8-signed-out");
		},
	},
];
