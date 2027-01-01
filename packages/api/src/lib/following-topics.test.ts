import { beforeEach, describe, expect, it, mock } from "bun:test";
import type { Doc } from "@updatenight/db/testing/memory-mongo";
import type { FollowTopicRef } from "@updatenight/types";
import { memoryModel } from "../../test-fixtures/memory-model.ts";
import type { PlacedRow } from "./following-rows.ts";

// How the topic rows are read, grouped by day and ended at a horizon.

const entries = memoryModel([]);
const news = memoryModel([]);
const posts = memoryModel([]);

mock.module("@updatenight/db", () => ({
	CommunityPost: posts,
	connectMongo: () => Promise.resolve(),
	Entry: entries,
	News: news,
}));

const { byNewest, cursorText, endOf, readCursor } = await import(
	"./following-rows.ts"
);
const { countTopicRows, groupByTopic, topicFinder, topicRows } = await import(
	"./following-topics.ts"
);

const AGENTS: FollowTopicRef = {
	key: "ai-agents",
	kind: "tag",
	name: "#ai-agents",
};
const TOOLS: FollowTopicRef = {
	key: "developer-tools",
	kind: "category",
	name: "Developer Tools",
};
const READER = {
	hidden: [],
	people: ["friend"],
	publishers: ["followed"],
	topics: [TOOLS, AGENTS],
	userId: "me",
};
// Noon in Singapore, so the hours before and after are the same day there.
const NOON = Date.parse("2026-12-20T12:00:00+08:00");
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const AS_OF = new Date(NOON + HOUR);

let sequence = 0;
function nextId() {
	sequence += 1;
	return sequence.toString(16).padStart(24, "0");
}

function addTool(time: number, extra: Doc = {}) {
	const _id = nextId();
	entries.rows.push({
		_id,
		categories: ["Developer Tools"],
		kind: "tool",
		name: `Tool ${_id.slice(-2)}`,
		publishedAt: new Date(time),
		status: "published",
		tags: [],
		...extra,
	});
	return _id;
}

const placed = (at: number, row: Doc): PlacedRow => ({
	at: new Date(at),
	id: nextId(),
	kind: "entry",
	row: { _id: "x", ...row },
});

beforeEach(() => {
	for (const store of [entries, news, posts]) {
		store.rows.length = 0;
	}
});

describe("topicFinder", () => {
	const find = topicFinder([TOOLS, AGENTS]);

	it("names the tag before the category", () => {
		const row = {
			_id: 1,
			categories: ["Developer Tools"],
			tags: ["ai-agents"],
		};
		expect(find("entry", row)).toEqual(AGENTS);
		expect(find("entry", { ...row, tags: [] })).toEqual(TOOLS);
	});

	it("reads a post's tags in any spelling, and never its text", () => {
		expect(find("post", { _id: 1, tags: ["ai agents"] })).toEqual(AGENTS);
		expect(
			find("post", { _id: 1, body: "All about #ai-agents", tags: [] })
		).toBeUndefined();
	});
});

describe("groupByTopic", () => {
	it("puts three of a day together and leaves two alone", () => {
		const row = { categories: ["Developer Tools"], name: "One" };
		const rows = [
			placed(NOON, row),
			placed(NOON - HOUR, { ...row, name: "Two" }),
			placed(NOON - 2 * HOUR, { ...row, name: "Three" }),
			placed(NOON - DAY, row),
			placed(NOON - DAY - HOUR, row),
		];
		const out = groupByTopic(rows, [TOOLS]).toSorted(byNewest);
		expect(out).toHaveLength(3);
		expect(out[0]?.group).toMatchObject({
			id: rows[0]?.id,
			ids: rows.slice(0, 3).map(({ id }) => id),
			itemKind: "entry",
			names: ["One", "Two", "Three"],
			topic: TOOLS,
			total: 3,
		});
		expect(out.slice(1).map((one) => one.from)).toEqual([TOOLS, TOOLS]);
	});

	it("puts a row with two followed topics in one place only", () => {
		const row = { categories: ["Developer Tools"], tags: ["ai-agents"] };
		const out = groupByTopic([placed(NOON, row)], [TOOLS, AGENTS]);
		expect(out.map((one) => one.from)).toEqual([AGENTS]);
	});
});

describe("topicRows", () => {
	const read = (input: Partial<Parameters<typeof topicRows>[1]> = {}) =>
		topicRows(READER, { asOf: AS_OF, cursor: null, limit: 20, ...input });

	it("leaves out what the followed people and publishers bring", async () => {
		addTool(NOON, { brandId: "followed" });
		const shown = addTool(NOON, { brandId: "other" });
		const post = {
			createdAt: new Date(NOON),
			deletedAt: null,
			ownerPublic: true,
			status: "published",
			tags: ["agents"],
			type: "discussion",
		};
		posts.rows.push(
			{ ...post, _id: nextId(), authorId: "friend" },
			{ ...post, _id: nextId(), authorId: "me" },
			{ ...post, _id: "other-post", authorId: "stranger" }
		);
		const { horizon, rows } = await read();
		expect(rows.map(({ id }) => id).toSorted()).toEqual(
			[shown, "other-post"].toSorted()
		);
		expect(horizon).toBeNull();
	});

	it("counts a group up to the time of the first page", async () => {
		for (let n = 0; n < 4; n++) {
			addTool(NOON - n * 1000);
		}
		const [first] = (await read()).rows;
		addTool(AS_OF.getTime() + 1000);
		const [again] = (await read()).rows;
		expect(again).toEqual(first);
		expect(again?.group?.total).toBe(4);
	});

	it("does not give a group again after the cursor", async () => {
		for (let n = 0; n < 4; n++) {
			addTool(NOON - n * HOUR);
			addTool(NOON - DAY - n * HOUR);
		}
		const [today, yesterday] = (await read()).rows.toSorted(byNewest);
		const next = await read({ cursor: today ?? null });
		expect(next.rows.map(({ id }) => id)).toEqual([yesterday?.id ?? ""]);
	});

	it("never reads a day in part", async () => {
		// Three a day, and a read that ends in the middle of the second day.
		for (let day = 0; day < 4; day++) {
			for (let n = 0; n < 3; n++) {
				addTool(NOON - day * DAY - n * HOUR);
			}
		}
		const page = await read({ limit: 1, readLimit: 5 });
		expect(page.rows.map((row) => row.group?.total)).toEqual([3, 3]);
		expect(page.horizon).toEqual(new Date("2026-12-19T00:00:00+08:00"));
		const rest = await read({
			cursor: endOf(page.horizon ?? AS_OF),
			limit: 5,
			readLimit: 5,
		});
		expect(rest.rows.map((row) => row.group?.total)).toEqual([3, 3]);
		expect(rest.horizon).toBeNull();
	});

	it("goes on when one day has more than a read", async () => {
		for (let n = 0; n < 9; n++) {
			addTool(NOON - n * 1000);
		}
		const older = addTool(NOON - DAY);
		const { horizon, rows } = await read({ readLimit: 4 });
		expect(rows).toHaveLength(2);
		expect(rows[1]?.id).toBe(older);
		expect(horizon).toBeNull();
	});
});

describe("countTopicRows", () => {
	it("counts the day once per thing", async () => {
		addTool(NOON, { tags: ["ai-agents"] });
		addTool(NOON - HOUR);
		addTool(NOON - DAY);
		addTool(NOON, { status: "draft" });
		news.rows.push({
			_id: nextId(),
			postedAt: new Date(NOON),
			status: "published",
			topics: ["ai-agents"],
		});
		const from = new Date(NOON - 2 * HOUR);
		expect(await countTopicRows(READER, { before: AS_OF, from })).toBe(3);
	});
});

describe("the cursor", () => {
	it("keeps the time of the first page, and reads one without it", () => {
		const place = { at: new Date(NOON), id: nextId(), kind: "entry" as const };
		const withTime = { ...place, asOf: AS_OF };
		expect(readCursor(cursorText(withTime))).toEqual(withTime);
		expect(readCursor(cursorText(place))).toEqual(place);
		expect(readCursor(`${cursorText(place)}-x`)).toBeNull();
	});
});
