// The admin imports a component library that is on the site already (#576).
// Words and pictures put there by hand stay, only what is missing is filled,
// and a page that says nothing does not empty what an earlier import wrote.

import assert from "node:assert/strict";
import { SITE, THEIR_WORDS } from "./feature-library-import.outside.mjs";
import { mongo, mongoJson } from "./real-site.stack.mjs";

export const alone = true; // the picture jobs take every library they find

const LIBRARY = "0000000000000000000e0e01";
const OURS = "Written by hand: calm parts for busy screens";
const BUTTON = "Written by hand: one press, one clear action";
const MENU = "Read by an earlier import: opens a list of places";
const INDEX = `https://${SITE}/docs/components`;
const MINE = { kind: "manual" };

const part = (nr, name, more) => ({
	_id: `0000000000000000000e0e${nr}`,
	componentLibrarySlug: "fern-ui",
	componentSlug: name.toLowerCase().replace(" ", "-"),
	homepageUrl: `${INDEX}/${name.toLowerCase().replace(" ", "-")}`,
	kind: "component",
	name,
	parentLibraryId: LIBRARY,
	slug: `${LIBRARY}-${name.toLowerCase().replace(" ", "-")}`,
	...more,
});

/** The card is not here yet. The library and the button have no picture. */
const ROWS = [
	{
		_id: LIBRARY,
		description: OURS,
		homepageUrl: `https://${SITE}`,
		kind: "component-library",
		name: "Fern UI",
		slug: "fern-ui",
		source: MINE,
		tagline: OURS,
	},
	part("02", "Fern Button", {
		description: BUTTON,
		source: MINE,
		tagline: BUTTON,
	}),
	part("03", "Fern Menu", {
		description: MENU,
		source: { kind: "component-library" },
		tagline: MENU,
	}),
];

const remove = () =>
	mongo(`
		const library = ObjectId("${LIBRARY}");
		db.entries.deleteMany({
			$or: [{ _id: library }, { parentLibraryId: library }],
		});
	`);

function startOver() {
	remove();
	mongo(`
		const at = new Date(Date.now() - 40 * 86400000);
		db.entries.insertMany(${JSON.stringify(ROWS)}.map((row) => ({
			categories: ["components"], createdAt: at, pricing: "free",
			publishedAt: at, sharedAt: at, status: "published", tags: ["react"],
			updatedAt: at, viewCount: 0, ...row, _id: ObjectId(row._id),
			...(row.parentLibraryId
				? { parentLibraryId: ObjectId(row.parentLibraryId) }
				: {}),
		})));
	`);
}

/** What is stored now, by the name of the entry. */
const stored = () =>
	mongoJson(`JSON.stringify(Object.fromEntries(
		db.entries.find({ homepageUrl: /^https:\\/\\/fern-ui\\.example/ }).toArray()
			.map(({ description, docsUrl, name, ogImage, status, tagline }) =>
				[name, { description, docsUrl, ogImage, status, tagline }])
	))`);

export const scenes = [
	{
		as: "root",
		name: "again",
		play: async ({ open, page, shot }) => {
			startOver();
			await open("/admin/scrape");
			const form = page.locator("form", {
				has: page.getByLabel("Component index URL"),
			});
			await form.getByLabel("Library name").fill("Fern UI");
			await form.getByLabel("Component index URL").fill(INDEX);
			await form.getByRole("button", { name: "Import library" }).click();
			await form.getByText("Done. 4 imported").waitFor();
			await form.scrollIntoViewIfNeeded();
			await shot("1-imported");

			const now = stored();
			const picture = `https://${SITE}/theirs.png`;
			assert.deepEqual(
				now["Fern UI"],
				{
					description: OURS,
					docsUrl: INDEX,
					ogImage: picture,
					status: "published",
					tagline: OURS,
				},
				"the words of the library"
			);
			assert.deepEqual(
				now["Fern Button"],
				{
					description: BUTTON,
					docsUrl: `${INDEX}/fern-button`,
					ogImage: picture,
					status: "published",
					tagline: BUTTON,
				},
				"the words of a component written by hand"
			);
			assert.equal(now["Fern Menu"].tagline, MENU, "an empty page emptied it");
			assert.equal(now["Fern Menu"].description, MENU);
			// The new one has only the words of the website, and waits for a look.
			assert.equal(now["Fern Card"].tagline, `${THEIR_WORDS}: Fern Card`);
			assert.equal(now["Fern Card"].status, "draft");

			const main = page.locator("main");
			await open("/libraries/fern-ui");
			await main.getByText(OURS).first().waitFor();
			await shot("2-library");
			await open("/libraries/fern-ui/fern-button");
			await main.getByText(BUTTON).first().waitFor();
			assert.equal(await main.getByText(THEIR_WORDS).count(), 0);
			await shot("3-component");
			remove();
		},
	},
];
