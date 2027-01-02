import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { Entry } from "@updatenight/db/models/entry.model";
import { Follow } from "@updatenight/db/models/follow.model";
import { News } from "@updatenight/db/models/news.model";
import { runNormalizeTagsCommand } from "./normalize-tags.ts";

// The scraper package has no direct mongoose dependency: use the models' own.
const mongoose = Follow.base;

// Runs only with BULK_TEST_MONGO_URL set, against its own random database
// that is dropped afterwards. Never point it at a database name in use.
const uri = process.env.BULK_TEST_MONGO_URL;
const dbName = `bulk_follows_test_${crypto.randomUUID().replaceAll("-", "")}`;
const integrationTest = uri ? test : test.skip;
const DAILY = new Date("2026-12-01T00:00:00.000Z");
const day = (nr: number) => new Date(Date.UTC(2026, 9, nr, 8, 30));

const everything = async () =>
	JSON.stringify([
		await Entry.find({}).sort({ _id: 1 }).lean(),
		await Follow.find({}).sort({ _id: 1 }).lean(),
	]);

// With the version that Mongoose gives every row, also the ones it makes again.
const follow = (followerId: string, targetId: string, createdAt: Date) => ({
	__v: 0,
	createdAt,
	followerId,
	targetId,
	targetKind: "tag",
});

beforeAll(async () => {
	if (!uri) {
		return;
	}
	await mongoose.connect(uri, { dbName });
	await Promise.all([Entry.init(), Follow.init(), News.init()]);
	// Past the hooks, as a row stored before the tags had one form.
	await Entry.collection.insertOne({
		description: "Keeps all of your logs in order.",
		kind: "tool",
		name: "Log lantern",
		slug: "log-lantern",
		status: "published",
		tags: ["agents"],
	});
	await Follow.collection.insertMany([
		follow("ada", "agents", day(1)),
		{ ...follow("bo", "agents", day(2)), dailySince: DAILY },
		follow("bo", "ai-agents", day(3)),
		follow("cy", "agents", day(4)),
		{ ...follow("cy", "ai-agent", day(5)), dailySince: DAILY },
		follow("dee", "ai-agents", day(6)),
	]);
});

afterAll(async () => {
	if (!uri) {
		return;
	}
	await mongoose.connection.dropDatabase();
	await mongoose.disconnect();
});

integrationTest(
	"normalize-tags --undo gives back the follows too",
	async () => {
		const folder = mkdtempSync(path.join(tmpdir(), "normalize-follows-"));
		const undo = path.join(folder, "normalize-tags.log");
		const lines: string[] = [];
		const deps = {
			log: (line: string) => {
				lines.push(line);
			},
			models: { Entry, Follow, News },
		};
		try {
			const before = await everything();
			await runNormalizeTagsCommand(deps, {});
			expect(await everything()).toBe(before);

			await runNormalizeTagsCommand(deps, { write: true });
			writeFileSync(undo, lines.join("\n"));
			const merged = await everything();
			expect(
				await Follow.find({ targetId: { $ne: "ai-agents" } }).lean()
			).toEqual([]);
			expect(await Follow.countDocuments({})).toBe(4);

			await runNormalizeTagsCommand(deps, { undo });
			expect(await everything()).toBe(merged);

			await runNormalizeTagsCommand(deps, { undo, write: true });
			// The order of the fields is not part of a follow: compare each alone.
			const [entries, follows] = JSON.parse(before);
			const [entriesNow, followsNow] = JSON.parse(await everything());
			expect(entriesNow).toEqual(entries);
			expect(followsNow).toEqual(follows);

			await runNormalizeTagsCommand(deps, { undo, write: true });
			expect(JSON.parse(await everything())[1]).toEqual(follows);
		} finally {
			rmSync(folder, { force: true, recursive: true });
		}
	}
);
