// The launchpad (#130): a project gets a day, moves, votes come in, the day
// passes. Paid places are off, as on the live site.

import {
	openOptions,
	optionOf,
	optionsGone,
	pickOption,
	readOptions,
} from "./pick.mjs";
import { mongo, mongoJson } from "./real-site.stack.mjs";

const DAY_MS = 86_400_000;
const dayOf = (offset) =>
	new Date(Date.now() + offset * DAY_MS).toISOString().slice(0, 10);
const FULL_DAY = dayOf(3);
const LAST_PLACE_DAY = dayOf(7);
const FREE_DAY = dayOf(5);
const NEXT_DAY = dayOf(6);

/** Projects of Cy on many days: today, a full day, and ten days back. */
export function prepare({ project }) {
	const days = [
		...Array.from({ length: 4 }, () => 0),
		...Array.from({ length: 10 }, () => 3),
		...Array.from({ length: 9 }, () => 7),
		...Array.from({ length: 10 }, (_, at) => [-1 - at, -1 - at]).flat(),
	].map(dayOf);
	return mongoJson(`
		const model = db.showcaseprojects.findOne({ _id: ObjectId("${project}") });
		const cy = db.showcaseprojects.findOne({ ownerHandle: "cy-new" })
			?? { ownerHandle: "cy-new", ownerName: "Cy Newcomer",
				ownerId: db.user.findOne({ email: "cy-new@example.com" })._id.toString() };
		const { ownerHandle, ownerId, ownerName } = cy;
		const places = {};
		const now = new Date();
		${JSON.stringify(days)}.forEach((day, at) => {
			places[day] = (places[day] ?? 0) + 1;
			const _id = new ObjectId();
			const long = at === 1;
			db.showcaseprojects.insertOne({
				...model, _id, ownerHandle, ownerId, ownerName, createdAt: now, updatedAt: now,
				tagline: long ? "A tagline that goes on for as long as the form lets it. ".repeat(3).trim() : "Tells you which test is slow, and why",
				title: long ? "Supercalifragilistic".repeat(5) : "Slow Test Finder " + (at + 1),
			});
			const past = day < ${JSON.stringify(dayOf(0))};
			db.launches.insertOne({
				projectId: _id.toString(), ownerId, day, lane: "free",
				place: places[day] + (day === ${JSON.stringify(dayOf(0))} ? 1 : 0),
				status: "scheduled", ...(past ? {} : { openFor: _id.toString() }),
				likedBy: Array.from({ length: past ? at : at === 2 ? 1204 : at }, (_, one) => "made-up-" + one),
				createdAt: now, updatedAt: now,
			});
		});
		JSON.stringify({ made: ${days.length} })`);
}

const TODAY = JSON.stringify(dayOf(0));
/** Takes back what a view before this one left. */
const startAgain = () =>
	mongo(`
		const mine = db.showcaseprojects.findOne({ title: "Night Reader" })._id.toString();
		db.launches.deleteMany({ $or: [{ projectId: mine }, { ownerId: "nobody" }] })`);

export const scenes = [
	{
		name: "visitor",
		play: async ({ open, page, shot }) => {
			await open("/launches");
			await shot("1-list");
			await shot("2-list-whole", { fullPage: true });
			await page.getByRole("link", { name: "Older launches" }).click();
			await page.getByRole("link", { name: "Back to today" }).waitFor();
			await shot("3-older", { fullPage: true });
			await open("/launches?before=2020-01-01");
			await page.getByText("No launches before this day").waitFor();
			await shot("4-nothing-older");
			await open("/launches");
			await page.locator("button[aria-pressed]").first().click();
			await page.waitForURL(/\/signup\?/);
			if (!decodeURIComponent(page.url()).includes("redirect=/launches")) {
				throw new Error(`signing in leads to ${page.url()}`);
			}
		},
	},
	{
		as: "bo",
		name: "vote",
		play: async ({ open, page, shot }) => {
			await open("/launches");
			const row = page.getByRole("listitem").filter({ hasText: "Log Lantern" });
			const heart = row.locator("button[aria-pressed]");
			await heart.focus();
			await page.keyboard.press("Space");
			await row.locator('button[aria-pressed="true"]').waitFor();
			await shot("1-voted");
			await open("/launches");
			await row.locator('button[aria-pressed="true"]').click();
			await row.locator('button[aria-pressed="false"]').waitFor();
			await page.waitForTimeout(500);
			await open("/launches");
			await row.locator('button[aria-pressed="false"]').waitFor();
		},
	},
	{
		as: "ada",
		name: "schedule",
		play: async ({ open, page, shot, view }) => {
			startAgain();
			await open("/launches/new");
			const day = page.getByLabel("Launch day");
			const days = await readOptions(day);
			if (!days.find(({ value }) => value === FULL_DAY)?.disabled) {
				throw new Error("a full day can be chosen");
			}
			await pickOption(page.getByLabel("Project", { exact: true }), {
				label: "Night Reader",
			});
			await pickOption(day, FREE_DAY);
			await shot("1-form");
			await page.getByRole("button", { name: "Schedule launch" }).click();
			await page.getByText("Launch scheduled for").waitFor();
			await shot("2-scheduled", { fullPage: view.width < 500 });
			const row = page
				.getByRole("listitem")
				.filter({ hasText: "Night Reader" })
				.first();
			await row.getByRole("button", { name: "Move" }).click();
			const dialog = page.getByRole("dialog", { name: "Choose another day" });
			await dialog.waitFor();
			await shot("3-move");
			await page.keyboard.press("Escape");
			await dialog.waitFor({ state: "hidden" });
			await row.getByRole("button", { name: "Move" }).click();
			await pickOption(dialog.getByLabel("New launch day"), NEXT_DAY);
			await dialog.getByRole("button", { name: "Save day" }).click();
			await page.getByText("Launch moved to").waitFor();
			await dialog.waitFor({ state: "hidden" });
			await shot("4-moved");
			await row.getByRole("button", { name: "Cancel" }).click();
			await page.getByText("Cancel this launch?").waitFor();
			await shot("5-cancel");
			await page.getByRole("button", { name: "Keep it" }).click();
			await page.getByText("Cancel this launch?").waitFor({ state: "hidden" });
			await row.getByRole("button", { name: "Cancel" }).click();
			await page.getByRole("button", { name: "Cancel launch" }).click();
			await page.getByText("Launch canceled.").waitFor();
			await row.waitFor({ state: "detached" });
			await shot("6-canceled");
		},
	},
	{
		as: "ada",
		name: "last-place-gone",
		play: async ({ open, page, shot }) => {
			startAgain();
			await open("/launches/new");
			const day = page.getByLabel("Launch day");
			await pickOption(day, LAST_PLACE_DAY);
			mongo(`db.launches.insertOne({ day: ${JSON.stringify(LAST_PLACE_DAY)},
				lane: "free", likedBy: [], openFor: "nobody", ownerId: "nobody",
				place: 10, projectId: "nobody", status: "scheduled" })`);
			await page.getByRole("button", { name: "Schedule launch" }).click();
			const note = page.getByRole("alert").filter({ hasText: "is full now." });
			await note.waitFor();
			// It names the day that the next press takes.
			const [next] = (await day.textContent()).split(",");
			await note.filter({ hasText: `${next} is chosen instead.` }).waitFor();
			// The list of days no longer offers the place that is gone.
			await optionOf(await openOptions(day), LAST_PLACE_DAY)
				.filter({ hasText: "1 free place" })
				.waitFor({ state: "detached" });
			await page.keyboard.press("Escape");
			await optionsGone(page);
			await shot("last-place-gone");
			startAgain();
		},
	},
	{
		as: "cy",
		context: { timezoneId: "Pacific/Auckland" },
		name: "many-own",
		play: async ({ open, shot }) => {
			await open("/launches/new");
			await shot("many-own", { fullPage: true });
		},
	},
	{
		as: "bo",
		name: "all-busy",
		play: async ({ open, page, shot }) => {
			await open("/launches/new");
			await page.getByText("Each of your projects has a launch").waitFor();
			await shot("all-busy");
		},
	},
	{
		as: "blank",
		name: "no-project",
		play: async ({ open, page, shot }) => {
			await open("/launches/new");
			await page.getByText("Add your project first").waitFor();
			await shot("no-project");
		},
	},
	{
		as: "ada",
		name: "none",
		play: async ({ open, page, shot }) => {
			mongo(
				`db.launches.updateMany({ status: "scheduled" }, { $set: { status: "aside" } })`
			);
			try {
				await open("/launches");
				await page.getByText("No launches today").waitFor();
				await shot("none");
				mongo(
					`db.launches.updateMany({ day: ${TODAY}, status: "aside" }, { $set: { status: "scheduled" } })`
				);
				await open("/launches/new?project=nothing");
				await shot("wrong-project");
			} finally {
				mongo(
					`db.launches.updateMany({ status: "aside" }, { $set: { status: "scheduled" } })`
				);
			}
		},
	},
];
