import { afterAll, beforeEach, expect, test } from "bun:test";
import { parseNamedMerges } from "@updatenight/db/dedupe-named";
import { CommunityPost } from "@updatenight/db/models/community-post.model";
import { Entry } from "@updatenight/db/models/entry.model";
import { ItemReaction } from "@updatenight/db/models/item-reaction.model";
import { News } from "@updatenight/db/models/news.model";
import { Report } from "@updatenight/db/models/report.model";
import { Save } from "@updatenight/db/models/save.model";
import { SharedStack } from "@updatenight/db/models/shared-stack.model";
import { ToolRequest } from "@updatenight/db/models/tool-request.model";
import { View } from "@updatenight/db/models/view.model";
import { doubleEntryStore, runDoubleEntries } from "./double-entries.ts";
import { type LibraryStore, libraryStore } from "./double-libraries.ts";

// The scraper package has no direct mongoose dependency: use the models' own.
const mongoose = Entry.base;

// Runs only with BULK_TEST_MONGO_URL set, against its own random database
// that is dropped afterwards. Never point it at a database name in use.
const uri = process.env.BULK_TEST_MONGO_URL;
const dbName = `bulk_libraries_test_${crypto.randomUUID().replaceAll("-", "")}`;
const integrationTest = uri ? test : test.skip;
const TIMEOUT = 120_000;

const MODELS = [
	CommunityPost,
	Entry,
	ItemReaction,
	News,
	Report,
	Save,
	SharedStack,
	ToolRequest,
	View,
];
const OLD = new Date("2026-10-01T00:00:00.000Z");

type Row = any;
let ids: Record<string, Row> = {};

async function insert(model: Row, fields: Row): Promise<Row> {
	const row = { createdAt: OLD, updatedAt: OLD, ...fields };
	return (await model.collection.insertOne(row)).insertedId;
}

const library = (slug: string, fields: Row) =>
	insert(Entry, {
		description: "Components with motion for your pages.",
		homepageUrl: "https://paceui.com",
		kind: "component-library",
		name: "PaceUI",
		slug,
		status: "published",
		...fields,
	});

const component = (name: string, of: string, fields: Row = {}) =>
	insert(Entry, {
		componentLibrarySlug: of,
		componentSlug: name,
		kind: "component",
		name,
		parentLibraryId: ids[of],
		slug: `${of}-${name}`,
		status: "published",
		viewCount: 2,
		...fields,
	});

const save = (entryId: Row, userId: string, fields: Row = {}) =>
	insert(Save, { entryId, organizationId: null, tags: [], userId, ...fields });

/** The same two libraries every time, with fresh ids. */
async function seed() {
	ids = {};
	ids.paceui = await library("paceui", { viewCount: 10 });
	ids["paceui-2"] = await library("paceui-2", {
		dedupeKeys: ["component-library:held-by-the-repeat"],
		docsUrl: "https://paceui.com/docs",
		viewCount: 5,
	});
	ids.button = await component("button", "paceui");
	ids.hero = await component("hero", "paceui");
	ids.button2 = await component("button", "paceui-2", { tagline: "Press it" });
	ids.card = await component("card", "paceui-2");
	await save(ids.button, "ann", { note: "mine", tags: ["a"] });
	await save(ids.button2, "ann", { note: "too", tags: ["b"] });
	await save(ids.button2, "ben");
	await save(ids.card, "ann");
	await save(ids["paceui-2"], "ben");
	const like = (itemId: Row, likedBy: string[]) =>
		insert(ItemReaction, {
			itemId: String(itemId),
			itemType: "entry",
			likedBy,
		});
	await like(ids.button, ["ann"]);
	await like(ids.button2, ["ann", "ben"]);
	await like(ids["paceui-2"], ["ann"]);
	await insert(CommunityPost, {
		authorId: "ben",
		body: "Works well.",
		target: { itemId: String(ids.button2), itemType: "entry" },
	});
	for (const entryId of [ids.button, ids.button2]) {
		await insert(View, { createdAt: new Date(), entryId, userId: "ann" });
		await insert(Report, {
			reporterId: "ann",
			targetId: String(entryId),
			targetType: "entry",
		});
	}
	await insert(SharedStack, {
		// Ids and no text, as the model stores them.
		items: [
			{ entryId: ids.hero, href: "/libraries/paceui/hero" },
			{ entryId: ids.button2, href: "/libraries/paceui-2/button" },
		],
		ownerId: "ann",
		publicId: "stack",
	});
	await insert(News, {
		relatedEntries: [ids.paceui, ids["paceui-2"]],
		sourceUrl: "https://news.dev/1",
		title: "PaceUI ships",
	});
}

const everything = async () =>
	JSON.stringify(
		await Promise.all(
			MODELS.map((model: Row) => model.find({}).sort({ _id: 1 }).lean())
		)
	);

/** All rows without what differs in each try: ids, dates of an archive. */
async function outcome() {
	const names = Object.entries(ids).map(
		([name, id]) => [String(id), name] as const
	);
	let text = await everything();
	for (const [id, name] of names) {
		text = text.replaceAll(id, name);
	}
	return (JSON.parse(text) as Row[][]).map((rows) =>
		rows.map(({ _id, updatedAt, createdAt, ...row }) => row)
	);
}

const MERGES = parseNamedMerges("paceui=paceui-2");
async function run(write: boolean, libraries: LibraryStore = libraryStore) {
	const lines: string[] = [];
	const store = { ...doubleEntryStore, libraries };
	const result = await runDoubleEntries(
		store,
		{ merges: MERGES, write },
		(line) => lines.push(line)
	);
	return { lines, result, text: lines.join("\n") };
}

/** The real store, which stops before the write with this number. */
function stopsAt(limit: number): LibraryStore {
	let writes = 0;
	const count = () => {
		if (++writes > limit) {
			throw new Error("stopped");
		}
	};
	return {
		...libraryStore,
		archive: (...args) => {
			count();
			return libraryStore.archive(...args);
		},
		change: (...args) => {
			count();
			return libraryStore.change(...args);
		},
		move: (...args) => {
			count();
			return libraryStore.move(...args);
		},
	};
}

const entryOf = (id: Row): Promise<Row> => Entry.findById(id).lean();

beforeEach(async () => {
	if (!uri) {
		return;
	}
	if (mongoose.connection.readyState === 0) {
		await mongoose.connect(uri, { dbName });
		await Promise.all(MODELS.map((model: Row) => model.init()));
	}
	await Promise.all(MODELS.map((model: Row) => model.deleteMany({})));
	await seed();
}, TIMEOUT);

afterAll(async () => {
	if (!uri) {
		return;
	}
	await mongoose.connection.dropDatabase();
	await mongoose.disconnect();
}, TIMEOUT);

integrationTest(
	"the report reads all and writes nothing",
	async () => {
		const before = await everything();
		const { result, text } = await run(false);
		expect(result).toEqual({ archived: 0, merged: 0, refused: 0 });
		expect(text).toContain("on both 1: button");
		expect(text).toContain("moves to paceui 1: card");
		expect(text).toContain("only on paceui 1: hero");
		expect(text).toContain(
			"button (both): paceui: saves 1, likes 1, views 1, reports 1; repeat: saves 2, likes 2, comments 1, views 1, reports 1, shared stacks 1"
		);
		expect(await everything()).toBe(before);
		console.log(text);
	},
	TIMEOUT
);

integrationTest(
	"--write makes one library and keeps what people did, once each",
	async () => {
		const { result } = await run(true);
		expect(result).toEqual({ archived: 1, merged: 1, refused: 0 });

		expect(await entryOf(ids.card)).toMatchObject({
			componentLibrarySlug: "paceui",
			parentLibraryId: ids.paceui,
			status: "published",
		});
		expect(await entryOf(ids.button2)).toMatchObject({
			duplicateOf: ids.button,
			status: "archived",
		});
		expect(await entryOf(ids["paceui-2"])).toMatchObject({
			duplicateOf: ids.paceui,
			status: "archived",
		});
		expect(await entryOf(ids.button)).toMatchObject({
			tagline: "Press it",
			viewCount: 4,
		});
		const kept = await entryOf(ids.paceui);
		expect(kept).toMatchObject({
			docsUrl: "https://paceui.com/docs",
			viewCount: 15,
		});
		expect(kept.dedupeKeys).toContain(
			"url:component-library:https://paceui.com"
		);

		const saves: Row[] = await Save.find({ entryId: ids.button })
			.sort({ userId: 1 })
			.lean();
		expect(saves.map(({ note, tags, userId }) => [userId, tags, note])).toEqual(
			[
				["ann", ["a", "b"], "mine\n\ntoo"],
				["ben", [], undefined],
			]
		);
		expect(await Save.countDocuments({ entryId: ids.paceui })).toBe(1);
		// Ann's second save is still there, with the archived component.
		expect(await Save.countDocuments({})).toBe(5);
		const likes = async (id: Row) =>
			((await ItemReaction.findOne({ itemId: String(id) }).lean()) as Row)
				?.likedBy;
		expect(await likes(ids.button)).toEqual(["ann", "ben"]);
		expect(await likes(ids.paceui)).toEqual(["ann"]);
		expect(
			await CommunityPost.countDocuments({
				"target.itemId": String(ids.button),
			})
		).toBe(1);
		expect(await View.countDocuments({ entryId: ids.button })).toBe(2);
		expect(await Report.countDocuments({ targetId: String(ids.button) })).toBe(
			1
		);
		const stack: Row = await SharedStack.findOne({}).lean();
		expect(stack.items[1]).toMatchObject({
			entryId: ids.button,
			href: "/libraries/paceui/button",
		});
		const story: Row = await News.findOne({}).lean();
		expect(story.relatedEntries.map(String)).toEqual([String(ids.paceui)]);
		expect(await Entry.countDocuments({})).toBe(6);
	},
	TIMEOUT
);

integrationTest(
	"a second run changes nothing",
	async () => {
		await run(true);
		const before = await everything();
		const { result, text } = await run(true);
		expect(text).toContain("has nothing left to do");
		expect(result).toEqual({ archived: 0, merged: 0, refused: 0 });
		expect(await everything()).toBe(before);
	},
	TIMEOUT
);

integrationTest(
	"a run that stopped at any write ends the same after another one",
	async () => {
		await run(true);
		const whole = await outcome();
		let stops = 0;
		for (let limit = 0; ; limit++) {
			await Promise.all(MODELS.map((model: Row) => model.deleteMany({})));
			await seed();
			const stopped = await run(true, stopsAt(limit)).then(
				() => false,
				() => true
			);
			if (!stopped) {
				break;
			}
			stops++;
			await run(true);
			expect({ limit, rows: await outcome() }).toEqual({ limit, rows: whole });
		}
		expect(stops).toBeGreaterThan(10);
	},
	TIMEOUT
);

integrationTest(
	"every row that changed has a line with what it was",
	async () => {
		const rowsOf = async () =>
			new Map(
				(JSON.parse(await everything()) as Row[][])
					.flat()
					.map((row) => [row._id as string, JSON.stringify(row)] as const)
			);
		const before = await rowsOf();
		const { lines } = await run(true);
		const was = lines.filter((line) => line.startsWith("  was ")).join("\n");
		const after = await rowsOf();
		const changed = [...before].filter(([id, row]) => after.get(id) !== row);
		expect(changed.length).toBeGreaterThan(8);
		for (const [id] of changed) {
			expect(was).toContain(`"_id":"${id}"`);
		}
	},
	TIMEOUT
);
