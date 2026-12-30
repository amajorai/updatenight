// What the cases of the job board (real-site.jobs.mjs) share: opening the
// board, reading its list and its filters, and a second team with many jobs.

import assert from "node:assert/strict";
import { isDeepStrictEqual } from "node:util";
import { API, mongo, mongoJson, WEB } from "./real-site.stack.mjs";

const WAIT_MS = 15_000;
/** The page's script has to run before a button does anything. */
export const READY_MS = 1500;
const DATA_JOBS = 22;
/** What a made-up job says about itself. */
export const ABOUT =
	"You keep the made-up numbers of a made-up team in order, and you say so when one of them looks wrong.";

export const text = JSON.stringify;

export async function ready(page, address) {
	const open = () => page.goto(`${WEB}${address}`, { waitUntil: "load" });
	try {
		await open();
	} catch (error) {
		// The search before this one can still be loading in WebKit, and it wins
		// over the new address once. A page that keeps moving fails here again.
		if (!String(error).includes("interrupted by another navigation")) {
			throw error;
		}
		await page.waitForLoadState("load");
		await open();
	}
	await page.waitForTimeout(READY_MS);
}

/** Waits until `read` gives `want`, and says what it gave when it does not. */
export async function settles(page, read, want, what) {
	const end = Date.now() + WAIT_MS;
	let got = await read();
	while (!isDeepStrictEqual(got, want) && Date.now() < end) {
		await page.waitForTimeout(100);
		got = await read();
	}
	assert.deepEqual(got, want, what);
}

/** Waits for the job board with exactly these filters in its address. */
export async function boardAt(page, want, what) {
	const read = () => {
		const url = new URL(page.url());
		return [
			url.pathname,
			Object.fromEntries([...url.searchParams].filter(([, value]) => value)),
		];
	};
	await settles(page, read, ["/jobs", want], `${what}: the address`);
}

/** Waits for the list to show exactly these jobs, in any order. */
export async function listShows(page, titles, what) {
	const read = async () => {
		const shown = await page
			.locator('section[aria-labelledby="job-list"] article h3:visible')
			.allInnerTexts();
		return shown.map((title) => title.trim()).sort();
	};
	await settles(page, read, [...titles].sort(), `${what}: the jobs`);
}

export const filterButton = (page, name) =>
	page.getByRole("button", { name: new RegExp(`^${name}: `) });

/** Waits for a filter's button to name this choice. */
export async function filterSays(page, name, choice) {
	await page
		.getByRole("button", { exact: true, name: `${name}: ${choice}` })
		.waitFor();
}

/** Picks a filter: in the menu on a wide screen, in the drawer on a phone. */
export async function pick(page, view, name, choice) {
	await filterButton(page, name).click();
	if (view.width > 500) {
		await page.getByRole("menuitem", { exact: true, name: choice }).click();
		return;
	}
	const drawer = page.getByRole("dialog", { exact: true, name });
	await drawer.getByRole("link", { exact: true, name: choice }).click();
	await drawer.waitFor({ state: "hidden" });
}

export async function search(page, label, words) {
	const field = page.getByLabel(label, { exact: true });
	await field.fill(words);
	await field.press("Enter");
}

export async function boardOf(query) {
	const answer = await fetch(`${API}/api/jobs?${new URLSearchParams(query)}`);
	return (await answer.json()).items.map((job) => job.title);
}

/** A second team: enough jobs for two pages, one closed and one run out. */
export async function addDataTeam(root) {
	const org = await root.call("POST", "/auth/organization/create", {
		name: "Harbour Lights",
		slug: "harbour-lights",
	});
	assert.ok(org?.id, "the second team was not made");
	const owner = mongoJson(
		`JSON.stringify(String(db.user.findOne({ email: ${text(root.email)} })._id))`
	);
	mongo(`
		const now = Date.now();
		const day = 86400000;
		const orgId = ${text(org.id)};
		const createdBy = ${text(owner)};
		db.domainverifications.insertOne({ orgId, domain: "example.org", token: "made-up", status: "verified", createdBy, verifiedAt: new Date(), createdAt: new Date(), updatedAt: new Date() });
		const job = (slug, title, age, more) => ({ orgId, createdBy, slug, title, role: "data", remote: "onsite", type: "full-time", location: "Lisbon", stack: ["COBOL"], stackKeys: ["cobol"], description: ${text(ABOUT)}, salary: "", applyUrl: "https://example.org/apply", status: "open", companyName: "Harbour Lights", companyDomain: "example.org", noticesSentAt: new Date(), expiresAt: new Date(now + 30 * day), createdAt: new Date(now - age * 1000), updatedAt: new Date(now), ...more });
		const rows = Array.from({ length: ${DATA_JOBS} }, (_, at) => job("made-up-data-" + (at + 1), "Data keeper " + (at + 1), at));
		Object.assign(rows[0], { stack: ["TypeScript"], stackKeys: ["typescript"] });
		rows.push(job("made-up-closed", "Closed keeper", 90, { status: "closed" }));
		rows.push(job("made-up-ended", "Ended keeper", 91, { expiresAt: new Date(now - day) }));
		db.jobs.insertMany(rows);
	`);
}
