// Old addresses of repeats that were merged twice: the first into a second,
// and that one later into a third. Whoever opens an old link gets the one that
// is still there, for a story (#565), for a tool, a skill and an MCP server
// (#574), and for their pages of alternatives (#575).

import assert from "node:assert/strict";
import { mongo } from "./real-site.stack.mjs";

const PATHS = { mcp: "/mcp", skill: "/skills", tool: "/tools" };
const KINDS = Object.keys(PATHS);
const NAMES = { mcp: "MCP server", skill: "Skill", tool: "Tool" };
/** In the order they were merged; the last one is still there. */
const STEPS = ["first", "second", "kept"];

const idOf = (group, step) => `e0d${group}${step}`.padStart(24, "0");
const slugOf = (kind, step) => `lanternfish-${kind}-${step}`;
const titleOf = (kind) => `Lanternfish ${NAMES[kind]}`;
const STORY = "Lanternfish reads a log twice as fast";
const storyPath = (step) => `/news/${idOf(9, STEPS.indexOf(step))}`;

const merged = (group, step) =>
	step < STEPS.length - 1
		? { duplicateOf: idOf(group, step + 1), status: "archived" }
		: { status: "published" };

const ENTRIES = KINDS.flatMap((kind, group) =>
	STEPS.map((step, at) => ({
		...merged(group, at),
		_id: idOf(group, at),
		homepageUrl: `https://${slugOf(kind, step)}.example`,
		kind,
		name: titleOf(kind),
		slug: slugOf(kind, step),
	}))
);
const STORIES = STEPS.map((step, at) => ({
	...merged(9, at),
	_id: idOf(9, at),
	sourceKey: `https://lanternfish.example/${step}`,
	sourceUrl: `https://lanternfish.example/${step}`,
	title: STORY,
}));

export function prepare() {
	mongo(`
		const at = new Date(Date.now() - 50 * 86400000);
		const withIds = ({ _id, duplicateOf, ...row }) => ({
			...row,
			_id: ObjectId(_id),
			...(duplicateOf ? { duplicateOf: ObjectId(duplicateOf) } : {}),
			createdAt: at, publishedAt: at, updatedAt: at,
		});
		db.entries.insertMany(${JSON.stringify(ENTRIES)}.map((row) => ({
			body: { overview: "It reads the logs." },
			categories: ["Developer Tools"],
			description: "A made-up entry of the test site.",
			pricing: "free", sharedAt: at, source: { kind: "manual" },
			tagline: "Reads long logs and says what went wrong",
			tags: ["logs"], viewCount: 0, ...withIds(row),
		})));
		db.news.insertMany(${JSON.stringify(STORIES)}.map((row) => ({
			category: "update", ingestedAt: at, postedAt: at,
			source: { kind: "feed" }, sourceName: "Lanternfish",
			summary: "The new version reads long logs in half the time.",
			topics: ["agents"], ...withIds(row),
		})));
	`);
}

/** Opens an old address and waits for the one it has to lead to. */
async function leadsTo({ open, page }, from, to) {
	await open(from);
	await page
		.waitForURL((url) => url.pathname === to)
		.catch(() =>
			assert.fail(`${from} stays at ${new URL(page.url()).pathname}`)
		);
}

const heading = (page, name) =>
	page.getByRole("heading", { level: 1, name }).first().waitFor();

export const scenes = [
	{
		name: "stories",
		play: async (scene) => {
			for (const step of ["first", "second"]) {
				await leadsTo(scene, storyPath(step), storyPath("kept"));
				await scene.page.getByText(STORY).first().waitFor();
			}
			await scene.shot("story");
		},
	},
	{
		name: "entries",
		play: async (scene) => {
			for (const kind of KINDS) {
				const pathOf = (step) => `${PATHS[kind]}/${slugOf(kind, step)}`;
				for (const step of ["first", "second"]) {
					await leadsTo(scene, pathOf(step), pathOf("kept"));
				}
				await heading(scene.page, titleOf(kind));
				await scene.shot(`entry-${kind}`);
			}
		},
	},
	{
		name: "alternatives",
		play: async (scene) => {
			for (const kind of KINDS) {
				const pathOf = (step) =>
					`${PATHS[kind]}/${slugOf(kind, step)}/alternatives`;
				for (const step of ["second", "first"]) {
					await leadsTo(scene, pathOf(step), pathOf("kept"));
				}
				await heading(scene.page, new RegExp(titleOf(kind)));
				await scene.shot(`alternatives-${kind}`);
			}
		},
	},
];
