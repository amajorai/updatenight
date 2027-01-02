import { afterAll, beforeAll, expect, test } from "bun:test";
import { parseNamedMerges } from "@updatenight/db/dedupe-named";
import { Entry } from "@updatenight/db/models/entry.model";
import { News } from "@updatenight/db/models/news.model";
import { spawnSync } from "bun";
import { doubleEntryStore, runDoubleEntries } from "./double-entries.ts";
import { runEntryCodes } from "./entry-repairs.ts";

// The scraper package has no direct mongoose dependency: use the models' own.
const mongoose = Entry.base;

// Runs only with BULK_TEST_MONGO_URL set, against its own random database
// that is dropped afterwards. Never point it at a database name in use.
const uri = process.env.BULK_TEST_MONGO_URL;
const dbName = `bulk_repairs_test_${crypto.randomUUID().replaceAll("-", "")}`;
const integrationTest = uri ? test : test.skip;
const CLI = new URL("./cli.ts", import.meta.url).pathname;
const REPO = "https://github.com/papra-hq/papra";

const everything = async () =>
	JSON.stringify([
		await Entry.find({}).sort({ _id: 1 }).lean(),
		await News.find({}).sort({ _id: 1 }).lean(),
	]);
const bySlug = (slug: string): Promise<any> => Entry.findOne({ slug }).lean();

/** Past the hooks, as rows stored before the keys are. */
function seed(slug: string, fields: Record<string, unknown>) {
	return Entry.collection.insertOne({
		description: "Keeps all of your documents in order.",
		kind: "tool",
		name: slug,
		slug,
		status: "published",
		updatedAt: new Date("2026-10-01T00:00:00.000Z"),
		viewCount: 1,
		...fields,
	});
}

beforeAll(async () => {
	if (!uri) {
		return;
	}
	await mongoose.connect(uri, { dbName });
	await Promise.all([Entry.init(), News.init()]);
	const papra = { homepageUrl: "https://papra.app", name: "Papra" };
	const other = { homepageUrl: "https://other.dev", name: "Other" };
	await seed("papra", { ...papra, homepageUrl: "https://papra.app/en" });
	const repeat = await seed("papra-64l1ux", {
		...papra,
		dedupeKeys: ["tool:held-by-the-repeat"],
		repoUrl: REPO,
		viewCount: 7,
	});
	await seed("other", other);
	await seed("other-2", other);
	await seed("junk", { description: "asdf", name: "test" });
	await seed("button", {
		componentSlug: "button",
		description: "It&#x27;s a button. Tom &amp; Ann.",
		kind: "component",
		tagline: "It&#x27;s a button",
	});
	await News.collection.insertOne({
		relatedEntries: [repeat.insertedId],
		sourceUrl: "https://news.dev/1",
		status: "published",
		title: "Papra ships",
	});
});

afterAll(async () => {
	if (!uri) {
		return;
	}
	await mongoose.connection.dropDatabase();
	await mongoose.disconnect();
});

integrationTest("entry-codes on a real database", async () => {
	const lines: string[] = [];
	const log = (line: string) => lines.push(line);
	const before = await everything();
	expect(await runEntryCodes(Entry, {}, log)).toMatchObject({ found: 1 });
	expect(await everything()).toBe(before);
	const old = await bySlug("button");
	expect(await runEntryCodes(Entry, { write: true }, log)).toEqual({
		errors: 0,
		found: 1,
		repaired: 1,
	});
	expect(await bySlug("button")).toEqual({
		...old,
		description: "It's a button. Tom &amp; Ann.",
		tagline: "It's a button",
	});
	expect(await runEntryCodes(Entry, {}, log)).toMatchObject({ found: 0 });
	console.log(lines.join("\n"));
});

integrationTest(
	"a report makes no collection and no index",
	async () => {
		const name = `${dbName}_report`;
		const db = mongoose.connection.useDb(name);
		const reports = [
			["entry-dates"],
			["repo-links"],
			["double-entries", "--merge", "a=a-2"],
			["normalize-categories", "--no-ai", "--dry-run"],
			["failures"],
			["requeue-no-name"],
			["normalize-tags"],
			["entry-texts"],
			["pictures"],
			["store-pictures"],
			["replace-cards"],
			["capture-previews"],
			["outlets", "--dry-run"],
			["makers", "--dry-run"],
			["media-backfill", "--dry-run"],
			["video-shapes", "--dry-run"],
		];
		for (const argv of reports) {
			const run = spawnSync(["bun", CLI, ...argv], {
				env: {
					...process.env,
					DATABASE_URL: `${uri}/${name}`,
					// Only read as the start of an address: a report uploads nothing.
					R2_PUBLIC_URL: "https://files.example.com",
					SKIP_ENV_VALIDATION: "1",
				},
			});
			const said = `${run.stdout}${run.stderr}`;
			// The one of the app stores writes its name with a space.
			expect(said.replaceAll(" ", "-")).toContain(argv[0]);
			expect(said).not.toContain("rror:");
			// double-entries finds neither of its two entries here.
			const exit = argv[0] === "double-entries" ? 1 : 0;
			expect({ argv, exit: run.exitCode }).toEqual({ argv, exit });
			expect({ argv, made: await db.listCollections() }).toEqual({
				argv,
				made: [],
			});
		}
	},
	100_000
);

integrationTest("double-entries on a real database", async () => {
	const lines: string[] = [];
	const merges = parseNamedMerges("papra=papra-64l1ux");
	const run = (write: boolean) =>
		runDoubleEntries(doubleEntryStore, { merges, write }, (line) =>
			lines.push(line)
		);
	const before = await everything();
	expect(await run(false)).toEqual({ archived: 0, merged: 0, refused: 0 });
	expect(await everything()).toBe(before);
	const rest = ["other", "other-2", "junk", "button"];
	const untouched = await Promise.all(rest.map(bySlug));

	expect(await run(true)).toEqual({ archived: 1, merged: 1, refused: 0 });
	const keep = await bySlug("papra");
	const repeat = await bySlug("papra-64l1ux");
	expect(keep).toMatchObject({
		homepageUrl: "https://papra.app",
		repoUrl: REPO,
		status: "published",
		viewCount: 8,
	});
	expect(keep.dedupeKeys.length).toBeGreaterThan(0);
	expect(repeat).toMatchObject({ duplicateOf: keep._id, status: "archived" });
	expect(repeat.dedupeKeys).toBeUndefined();
	const story: any = await News.findOne({}).lean();
	expect(story).toMatchObject({ status: "published" });
	expect(story.relatedEntries).toEqual([keep._id]);
	expect(await Promise.all(rest.map(bySlug))).toEqual(untouched);

	// Once merged, there is nothing left to do.
	expect(await run(true)).toMatchObject({ archived: 0, refused: 1 });
	console.log(lines.join("\n"));
});
