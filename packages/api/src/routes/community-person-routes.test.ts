import { beforeEach, describe, expect, it, mock } from "bun:test";
import type { Doc } from "@updatenight/db/testing/memory-mongo";
import { appWithViewer } from "../../test-fixtures/test-app.ts";
import { threadStore } from "../../test-fixtures/thread-store.ts";
import type { AppEnv } from "../types.ts";

// The rest of each tab of a person's page, read after the last row the page
// came with, for a visitor, the owner and somebody who reported posts.

const store = threadStore();
const { database, posts, reports } = store;
const projects = database.ShowcaseProject;

mock.module("@updatenight/db", () => database);

const { community } = await import("./community.ts");

type Viewer = AppEnv["Variables"]["user"];
const session = { viewer: null as Viewer };
const app = appWithViewer("/community", community, () => session.viewer);

const ADA = { id: "user-1", email: "ada@example.test", name: "Ada" } as Viewer;
const CAL = { id: "user-3", email: "cal@example.test", name: "Cal" } as Viewer;
const START = Date.parse("2026-06-01T12:00:00.000Z");

interface Row {
	createdAt: string;
	held?: unknown;
	id: string;
}

const idOf = (index: number) => index.toString(16).padStart(24, "0");

/** A row made `index` minutes after the start; a later one is newer. */
function rowOf(index: number, more: Doc = {}): Doc {
	return {
		_id: idOf(index),
		createdAt: new Date(START + index * 60_000),
		ownerPublic: true,
		status: "published",
		tags: [],
		...more,
	};
}

function postOf(index: number, more: Doc = {}): Doc {
	return rowOf(index, {
		authorHandle: "ada",
		authorId: "user-1",
		authorName: "Ada",
		body: `Post ${index}`,
		deletedAt: null,
		likedBy: [],
		replyCount: 0,
		replyToId: null,
		rootId: null,
		target: null,
		type: "discussion",
		...more,
	});
}

async function read(path: string) {
	const response = await app.request(`/community/people/${path}`);
	return {
		body: await response.json(),
		cache: response.headers.get("Cache-Control"),
		status: response.status,
	};
}

const after = (row: Row | undefined) =>
	row ? `?after=${new Date(row.createdAt).getTime()}_${row.id}` : "";
const ids = (rows: Row[]) => rows.map((row) => row.id);
const downFrom = (index: number, count: number) =>
	Array.from({ length: count }, (_, step) => idOf(index - step));

beforeEach(() => {
	store.reset();
	projects.rows.length = 0;
	session.viewer = null;
});

describe("the rest of a person's page", () => {
	it("reaches every post the tab counts, each once", async () => {
		for (let index = 1; index <= 45; index += 1) {
			posts.rows.push(postOf(index));
		}
		const page = await read("ada");
		expect(page.body.counts.posts).toBe(45);
		const first: Row[] = page.body.posts;
		// Written while the page is open: it moves no row of the rest.
		posts.rows.push(postOf(46));
		const second = await read(`ada/posts${after(first.at(-1))}`);
		expect(second.body.more).toBe(true);
		const third = await read(`ada/posts${after(second.body.items.at(-1))}`);
		expect(third.body.more).toBe(false);
		const all = [...first, ...second.body.items, ...third.body.items];
		expect(ids(all)).toEqual(downFrom(45, 45));
	});

	it("skips none of the posts made at the same moment", async () => {
		for (let index = 1; index <= 25; index += 1) {
			posts.rows.push(postOf(index, { createdAt: new Date(START) }));
		}
		const { body } = await read("ada");
		const rest = await read(`ada/posts${after(body.posts.at(-1))}`);
		expect(ids([...body.posts, ...rest.body.items])).toEqual(downFrom(25, 25));
	});

	it("gives articles, replies and projects each their own rest", async () => {
		const article = { excerpt: "", readingMinutes: 1, title: "Long" };
		for (let index = 1; index <= 30; index += 1) {
			posts.rows.push(postOf(index, { article }));
			posts.rows.push(
				postOf(index + 100, { replyToId: idOf(1), type: "reply" })
			);
			projects.rows.push(rowOf(index, { ownerId: "user-1", title: "App" }));
		}
		const { body } = await read("ada");
		expect(body.counts).toMatchObject({
			articles: 30,
			projects: 30,
			replies: 30,
		});
		const articles = await read(`ada/articles${after(body.articles.at(-1))}`);
		expect(ids(articles.body.items)).toEqual(downFrom(10, 10));
		const last = body.replies.at(-1).reply;
		const replies = await read(`ada/replies${after(last)}`);
		const said = replies.body.items.map(({ reply }: { reply: Row }) => reply);
		expect(ids(said)).toEqual(downFrom(110, 10));
		expect(replies.body.items[0].parent.id).toBe(idOf(1));
		const others = await read(`ada/projects${after(body.projects.at(-1))}`);
		expect(ids(others.body.items)).toEqual(downFrom(6, 6));
	});

	it("leaves out hidden work and what the viewer reported", async () => {
		posts.rows.push(
			postOf(1),
			postOf(2, { status: "hidden" }),
			postOf(3, { deletedAt: new Date(START) }),
			postOf(4, { ownerPublic: false }),
			postOf(5)
		);
		expect(ids((await read("ada/posts")).body.items)).toEqual([
			idOf(5),
			idOf(1),
		]);
		session.viewer = CAL;
		reports.rows.push({
			reporterId: "user-3",
			targetId: idOf(5),
			targetType: "post",
		});
		expect(ids((await read("ada/posts")).body.items)).toEqual([idOf(1)]);
	});

	it("shows a hidden profile's rest only to its owner", async () => {
		for (const row of database.BuilderProfile.rows) {
			row.isPublic = false;
		}
		posts.rows.push(postOf(1, { ownerPublic: false }));
		expect((await read("ada/posts")).status).toBe(404);
		session.viewer = CAL;
		expect((await read("ada/posts")).status).toBe(404);
		session.viewer = ADA;
		const own = await read("ada/posts");
		expect(ids(own.body.items)).toEqual([idOf(1)]);
		expect(own.cache).toBe("private, no-store");
	});

	it("refuses a wrong cursor and knows no other list", async () => {
		expect((await read("ada/posts?after=2")).status).toBe(400);
		const other = await app.request("/community/people/ada/likes");
		expect(other.status).toBe(404);
	});
});
