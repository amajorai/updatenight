// The folders of Saved and an entry that is no longer saved (#380): deleting
// a folder asks first and keeps what is in it, and the save panel of an old
// page tells apart what another device removed, a person who is signed out,
// and a server that could not be asked. Saving itself is in
// feature-save-like.scenes.mjs.

import assert from "node:assert/strict";
import { mongo, mongoJson } from "./real-site.stack.mjs";

const SAVED = "Added to Saved";
const REMOVED = "No longer saved";
const NOT_SAVED = "Add to Saved";
const QUESTION = "Delete this folder?";
const STAYS = "Everything in it stays in Saved.";
/** The page saved by the browser extension, in the folder that is deleted. */
const PAGE = "How to label forty jam jars";

/** Behind the site's service worker, WebKit does not show requests here. */
const NO_WORKER = { serviceWorkers: "block" };

const PLANNER = ["Thimblewick Planner", "thimblewick-planner"];
const TIMER = ["Rhubarb Timer", "rhubarb-timer"];

/** The maker and its tools; answers the tools' ids by slug. */
function addTools() {
	return mongoJson(`
		const at = new Date(Date.now() - 30 * 86400000);
		const brandId = db.brands.insertOne({
			name: "Saved Folder Works", slug: "saved-folder-works",
			website: "https://example.com", description: "Makes the tools of this look.",
			verified: true, createdAt: at, updatedAt: at,
		}).insertedId;
		const ids = {};
		for (const [name, slug] of ${JSON.stringify([PLANNER, TIMER])}) {
			ids[slug] = String(db.entries.insertOne({
				kind: "tool", name, slug, brandId,
				tagline: "Keeps small things where you left them",
				description: "A made-up entry of the test site.",
				homepageUrl: "https://example.com/" + slug,
				categories: ["Developer Tools"], tags: ["saved-folders"], pricing: "free",
				body: { overview: "It keeps small things.", keyFeatures: ["Small"], gettingStarted: "Open it." },
				status: "published", source: { kind: "manual" }, viewCount: 0,
				publishedAt: at, sharedAt: at, createdAt: at, updatedAt: at,
			}).insertedId);
		}
		JSON.stringify(ids);
	`);
}

/** Otis keeps two tools in Saved, on the free plan. */
export async function prepare({ people }) {
	const Person = people.ada.constructor;
	const otis = new Person("Otis Lanyard", "otis-lanyard");
	await otis.join();
	await otis.profile();
	const ids = addTools();
	const userId = mongoJson(
		`JSON.stringify(String(db.user.findOne({ email: ${JSON.stringify(otis.email)} })._id))`
	);
	Object.assign(people, { otis });
	return { ids, userId };
}

/** Nothing saved and no folder, as before the first view. */
function forget({ userId }) {
	mongo(`
		const mine = { userId: { $in: ["${userId}", new ObjectId("${userId}")] } };
		db.saves.deleteMany(mine);
		db.getCollection("collections").deleteMany(mine);
		db.library_items.deleteMany(mine);
	`);
}

async function makeFolder(person, name) {
	const made = await person.call("POST", "/library/collections", { name });
	return made._id;
}

const keep = (person, entryId, collectionIds = []) =>
	person.call("POST", "/library/saves", { collectionIds, entryId });

/** What another device does: the open page hears nothing of it. */
const removeElsewhere = (person, entryId) =>
	person.call("DELETE", `/library/saves/by-entry/${entryId}`);

const held = (person, entryId) =>
	person.call("GET", `/library/saves/check?entryId=${entryId}`);

/** The bookmark of an entry, which is filled only when it is saved. */
async function bookmark(page, [name], saved) {
	const button = page
		.getByRole("button", {
			exact: true,
			name: saved ? `${name} saved, open options` : `Save ${name}`,
		})
		.filter({ visible: true })
		.first();
	await button.waitFor();
	assert.equal(
		await button.locator("svg.lucide-bookmark").getAttribute("fill"),
		saved ? "currentColor" : "none",
		`${name}: the bookmark's filling`
	);
	return button;
}

const panel = (page, name) => page.getByRole("dialog", { exact: true, name });

/** The pill of a folder says how many entries and saved pages it holds. */
const pill = (page, name, count) =>
	page.getByRole("button", { name: new RegExp(`^${name}\\s*${count}$`) });

/** Below 640 px it is a drawer at the bottom of the screen. */
async function standsWhereItShould(page, view, box) {
	const drawer = page
		.locator('[data-slot="drawer-content"]')
		.filter({ visible: true });
	if (view.width >= 640) {
		assert.equal(await drawer.count(), 0, "a drawer on a wide screen");
		return;
	}
	assert.equal(await drawer.count(), 1, "no drawer on a phone");
	const { height, width, x, y } = await box.boundingBox();
	const screen = page.viewportSize();
	assert.ok(x >= 0 && x + width <= screen.width, "wider than the screen");
	const gap = screen.height - y - height;
	assert.ok(gap >= 0 && gap <= 16, `${gap}px over the bottom`);
	assert.ok(height <= screen.height / 2 + 1, "taller than half the screen");
}

async function closePanel(page, name) {
	await page.keyboard.press("Escape");
	await panel(page, name).waitFor({ state: "hidden" });
	// The drawer takes its own step off the history.
	await page.waitForTimeout(400);
}

export const scenes = [
	{
		as: "otis",
		context: NO_WORKER,
		name: "delete-folder",
		play: async ({ open, page, shot, site, view }) => {
			const { ids } = site["saved-folders"];
			const { otis } = site.people;
			const [planner, timer] = [ids[PLANNER[1]], ids[TIMER[1]]];
			forget(site["saved-folders"]);
			const kitchen = await makeFolder(otis, "Kitchen");
			const workshop = await makeFolder(otis, "Workshop");
			await keep(otis, planner, [workshop]);
			await keep(otis, timer, [workshop, kitchen]);
			await otis.call("POST", "/me/library/items", {
				folderId: workshop,
				note: "",
				source: "popup",
				tags: [],
				title: PAGE,
				type: "article",
				url: "https://example.com/jam-jars",
			});

			await open("/library");
			await pill(page, "Workshop", 3).click();
			const menu = page.getByRole("button", { name: "More for Workshop" });
			const remove = async () => {
				await menu.click();
				await page
					.getByRole("menuitem", { name: "Delete folder" })
					.or(
						page
							.getByRole("dialog")
							.getByRole("button", { name: "Delete folder" })
					)
					.click();
			};
			await remove();
			const question = page.getByRole("alertdialog", { name: QUESTION });
			await question.getByText(STAYS).waitFor();
			await question.getByText("Workshop").waitFor();
			await shot("1-delete-asks");
			await standsWhereItShould(page, view, question);

			// Cancel keeps the folder.
			await question.getByRole("button", { name: "Cancel" }).click();
			await question.waitFor({ state: "hidden" });
			await page.waitForTimeout(400);
			await pill(page, "Workshop", 3).waitFor();
			const before = await otis.call("GET", "/library/collections");
			assert.equal(before.length, 2, "Cancel deleted a folder");

			await remove();
			await question.getByRole("button", { name: "Delete folder" }).click();
			await menu.waitFor({ state: "hidden" });
			// Everything that was in it is still here, now outside of it.
			const allThere = async () => {
				await pill(page, "All", 3).waitFor();
				await pill(page, "Kitchen", 1).waitFor();
				await pill(page, "Unsorted", 2).waitFor();
				await bookmark(page, PLANNER, true);
				await bookmark(page, TIMER, true);
				await page.getByRole("link", { name: PAGE }).waitFor();
				assert.equal(await menu.count(), 0, "the folder is back");
			};
			await allThere();
			await shot("2-folder-deleted");
			const after = await otis.call("GET", "/library/collections");
			assert.deepEqual(
				after.map(({ name }) => name),
				["Kitchen"]
			);
			assert.deepEqual((await held(otis, planner)).collectionIds, []);
			assert.deepEqual((await held(otis, timer)).collectionIds, [kitchen]);

			await open("/library");
			await allThere();
			await shot("3-after-reload");
		},
	},
	{
		as: "otis",
		context: NO_WORKER,
		// The folder is ticked on a save that is gone, on purpose.
		expected: ["/library/saves/# answered 404"],
		name: "removed-elsewhere",
		play: async ({ open, page, shot, site, view }) => {
			const id = site["saved-folders"].ids[PLANNER[1]];
			const { otis } = site.people;
			forget(site["saved-folders"]);
			const kitchen = await makeFolder(otis, "Kitchen");
			await keep(otis, id, [kitchen]);

			// Removed while the page stays open.
			await open(`/tools/${PLANNER[1]}`);
			const button = await bookmark(page, PLANNER, true);
			await removeElsewhere(otis, id);
			await button.click();
			const gone = panel(page, REMOVED);
			const again = gone.getByRole("button", { name: "Save again" });
			await again.waitFor();
			await shot("4-no-longer-saved");
			assert.equal(await gone.getByText("Sign in").count(), 0, "says Sign in");
			await standsWhereItShould(page, view, gone);

			// Saving it again leaves the panel open, with the folders.
			await again.click();
			const saved = panel(page, SAVED);
			const folder = saved.getByRole("button", {
				exact: true,
				name: "Kitchen",
			});
			await folder.waitFor();
			assert.equal(await folder.getAttribute("aria-pressed"), "false");
			assert.equal((await held(otis, id)).saved, true);
			await shot("5-saved-again");

			// Removed while the panel stays open: ticking a folder finds out.
			await removeElsewhere(otis, id);
			await folder.click();
			await again.waitFor();
			assert.equal((await held(otis, id)).saved, false);
			await closePanel(page, REMOVED);

			// The empty bookmark then saves it, as always.
			await (await bookmark(page, PLANNER, false)).click();
			await folder.waitFor();
			await closePanel(page, SAVED);
			await open(`/tools/${PLANNER[1]}`);
			await bookmark(page, PLANNER, true);
			assert.equal((await held(otis, id)).saved, true);
		},
	},
	{
		as: "otis",
		context: NO_WORKER,
		// One answer is made to fail, and then the person is signed out.
		expected: ["/library/saves/check?entryId=# answered 503", "answered 401"],
		name: "not-known",
		play: async ({ context, open, page, shot, site }) => {
			const id = site["saved-folders"].ids[TIMER[1]];
			const { otis } = site.people;
			forget(site["saved-folders"]);
			await keep(otis, id, [await makeFolder(otis, "Kitchen")]);
			await open(`/tools/${TIMER[1]}`);
			const button = await bookmark(page, TIMER, true);

			// Could not be asked: it stays saved, in its folder.
			const calls = /\/api\/library\/saves\/check\?entryId=/;
			await page.route(calls, (route) =>
				route.fulfill({
					headers: {
						"access-control-allow-credentials": "true",
						"access-control-allow-origin": new URL(page.url()).origin,
					},
					json: { error: "Not now" },
					status: 503,
				})
			);
			const failed = page.waitForResponse(calls);
			await button.click();
			await failed;
			await panel(page, SAVED)
				.getByRole("button", { exact: true, name: "Kitchen", pressed: true })
				.waitFor();
			await page.waitForTimeout(400);
			await panel(page, SAVED).waitFor();
			await page.unroute(calls);
			await closePanel(page, SAVED);
			await bookmark(page, TIMER, true);

			// Signed out in another tab: only now it says "Sign in".
			await context.clearCookies();
			await button.click();
			await panel(page, NOT_SAVED)
				.getByRole("link", { exact: true, name: "Sign in" })
				.waitFor();
			await shot("6-signed-out");
			assert.equal(await panel(page, REMOVED).count(), 0);
		},
	},
];
