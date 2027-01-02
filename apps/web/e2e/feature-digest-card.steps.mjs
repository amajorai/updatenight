// Steps of feature-digest-card.scenes.mjs: where the form stands, pictures of
// it, and a ruler for its edges.

import assert from "node:assert/strict";
import { mongo, mongoJson } from "./real-site.stack.mjs";

/** The member's digest settings. */
export const settings = /\/api\/newsletter\/me(\?|$)/;
/** The first part of the newsletter page: its title and the form. */
export const MAIN_FORM = "main section >> nth=0";

/** How far two edges may be apart: less than the eye sees. */
const SAME = 1;
/** The room between the edge of a rail card and its words. */
const INSET = 16;
/** Round letters and the room in a line of text. */
const LOOSE = 5;

/** Opens the home page and gives its digest card, on a phone in its drawer. */
export async function cardOf({ open, page }) {
	await open("/");
	let place = page.getByRole("complementary").last();
	if (page.viewportSize().width < 500) {
		await page.getByRole("button", { name: "Open side panel" }).tap();
		place = page.getByRole("dialog", { name: "Side panel" });
		await place.waitFor();
	}
	const card = place.locator("section").filter({
		has: page.getByRole("heading", { exact: true, name: "Digest" }),
	});
	await card.waitFor();
	// The settings of a member arrive after the page.
	await page.waitForTimeout(1000);
	return card;
}

/** By its tag: a footer inside <main> has no role of its own. */
export const footerOf = (page) =>
	page
		.locator("footer")
		.getByRole("heading", { name: "The weekly digest" })
		.locator("..");

/** A picture of one part of the page with a little of what is around it. */
export async function cardShot({ page, shot }, name, place) {
	// In the middle, so the bar at the bottom of a phone or iPad covers nothing.
	await place.evaluate((part) =>
		part.scrollIntoView({ behavior: "instant", block: "center" })
	);
	await page.waitForTimeout(300);
	const box = await place.boundingBox();
	const { height, width } = page.viewportSize();
	const x = Math.max(0, box.x - 24);
	const y = Math.max(0, box.y - 24);
	await shot(name, {
		clip: {
			height: Math.min(height, box.y + box.height + 24) - y,
			width: Math.min(width, box.x + box.width + 24) - x,
			x,
			y,
		},
		quality: 95,
	});
}

/**
 * In the page: the outside edges of everything that is seen in `card`, line
 * by line. A pill is one thing; what stands in it has its own room.
 */
function edges(card) {
	const box = card.getBoundingClientRect();
	const pill = card.querySelector("form, div.rounded-full");
	const rows = [];
	const add = (what, { bottom, left, right, top }) =>
		rows.push({ bottom, left, right, top, what });
	if (pill) {
		add("pill", pill.getBoundingClientRect());
	}
	const texts = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
	while (texts.nextNode()) {
		const { currentNode: text } = texts;
		const parent = text.parentElement;
		if (
			!text.data.trim() ||
			pill?.contains(text) ||
			parent.closest(".sr-only") ||
			!parent.checkVisibility()
		) {
			continue;
		}
		const range = document.createRange();
		range.selectNodeContents(text);
		for (const line of range.getClientRects()) {
			add(text.data.trim().slice(0, 30), line);
		}
	}
	for (const path of card.querySelectorAll("svg path")) {
		if (!pill?.contains(path)) {
			add("arrow", path.getBoundingClientRect());
		}
	}
	// What stands on one height is one line: its first thing starts it.
	const lines = [];
	for (const row of rows.sort((a, b) => a.top - b.top)) {
		const middle = (row.top + row.bottom) / 2;
		const line = lines.find((one) => middle > one.top && middle < one.bottom);
		if (line) {
			if (row.left < line.left) {
				line.left = row.left;
				line.what = row.what;
			}
			line.right = Math.max(line.right, row.right);
			line.bottom = Math.max(line.bottom, row.bottom);
		} else {
			lines.push({ ...row });
		}
	}
	return {
		bottom: box.bottom - Math.max(...lines.map((line) => line.bottom)),
		lines: lines.map(({ left, right, what }) => ({
			left: left - box.left,
			right: box.right - right,
			what,
		})),
		pill: Boolean(pill),
		top: Math.min(...lines.map((line) => line.top)) - box.top,
	};
}

/** Everything in the card starts at one edge and nothing passes the other. */
export async function checkEdges(card, { inset = INSET } = {}) {
	const found = await card.evaluate(edges);
	const words = JSON.stringify(found);
	assert.ok(found.lines.length >= 3, `too few lines: ${words}`);
	for (const line of found.lines) {
		assert.ok(Math.abs(line.left - inset) <= SAME, `left edge: ${words}`);
		assert.ok(line.right >= inset - SAME, `right edge: ${words}`);
		if (line.what === "pill" || (inset > 0 && line.what === "Digest")) {
			assert.ok(Math.abs(line.right - inset) <= SAME, `right edge: ${words}`);
		}
	}
	if (inset > 0) {
		for (const room of [found.top, found.bottom]) {
			assert.ok(Math.abs(room - inset) <= LOOSE, `uneven room: ${words}`);
		}
	}
}

/** The line with these words, when it is there, takes one row. */
export async function checkOneRow(place, words) {
	for (const line of await place
		.locator("p")
		.filter({ hasText: words })
		.all()) {
		const rows = await line.evaluate((part) => {
			const { lineHeight } = getComputedStyle(part);
			return (
				part.getBoundingClientRect().height / Number.parseFloat(lineHeight)
			);
		});
		assert.ok(rows < 1.5, `"${words}" takes ${rows} rows`);
	}
}

/** The page of a sent issue; the archive gets one when it has none. */
export async function issueAddress(site) {
	const find = () =>
		mongoJson(
			"JSON.stringify(db.newsletterissues.findOne({ status: 'sent', kind: 'weekly' }, { _id: 0, slug: 1 }))"
		);
	let issue = find();
	if (!issue) {
		const made = await site.people.root.call(
			"POST",
			"/admin/newsletter/issues/draft",
			{ kind: "weekly" }
		);
		assert.ok(made?.issueId, "no draft");
		mongo(
			`db.newsletterissues.updateOne({ _id: ObjectId("${made.issueId}") }, { $set: { status: "sent", sentAt: new Date() } })`
		);
		issue = find();
	}
	return `/newsletter/${issue.slug}`;
}
