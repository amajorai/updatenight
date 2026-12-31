import { beforeEach, describe, expect, it, mock } from "bun:test";
import {
	ARTICLE_DRAFT_MAX_COUNT,
	ARTICLE_MAX_LENGTH,
} from "@updatenight/types";
import { memoryModel } from "../../test-fixtures/memory-model.ts";
import { fakeBudgetDatabase } from "../../test-fixtures/public-write-budgets.ts";
import { appWithViewer, jsonInit } from "../../test-fixtures/test-app.ts";
import type { AppEnv } from "../types.ts";

// Articles: written as a draft only their writer can read, published as one
// post of the feed, changed and deleted with it. Followed through an
// in-memory store.

const budgets = fakeBudgetDatabase();
const articles = memoryModel([]);
const drafts = memoryModel([]);
const posts = memoryModel([], {
	deletedAt: null,
	likedBy: [],
	replyToId: null,
	rootId: null,
	status: "published",
	tags: [],
	target: null,
});
const profiles = memoryModel([]);

mock.module("@updatenight/db", () => ({
	Article: articles,
	ArticleDraft: drafts,
	BuildEvent: memoryModel([]),
	BuilderProfile: profiles,
	CommunityPost: posts,
	connectMongo: budgets.connectMongo,
	Entry: memoryModel([]),
	ItemReaction: memoryModel([], { likedBy: [] }),
	News: memoryModel([]),
	Report: memoryModel([]),
	ShowcaseProject: memoryModel([]),
	View: budgets.View,
}));

const { community } = await import("./community.ts");

type Viewer = AppEnv["Variables"]["user"];
const ADA = { id: "user-1", email: "ada@example.test", name: "Ada" } as Viewer;
const BEN = { id: "user-2", email: "ben@example.test", name: "Ben" } as Viewer;
const session = { viewer: ADA as Viewer };
const app = appWithViewer("/community", community, () => session.viewer);

const FIRST = "aa0000000000000000000001";
const SECOND = "aa0000000000000000000002";
const TEXT = {
	cover: "https://files.example.test/cover.png",
	markdown: "# Day one\n\nWe wrote **a lot** and shipped it.",
	title: "What we learned",
};

async function send(method: string, path: string, body?: unknown) {
	const response = await app.request(
		`/community${path}`,
		jsonInit(method, body)
	);
	const text = await response.text();
	return {
		body: text ? JSON.parse(text) : null,
		cache: response.headers.get("Cache-Control"),
		status: response.status,
		text,
	};
}

const save = (id: string, body: object = TEXT) =>
	send("PUT", `/articles/${id}/draft`, body);
const publish = (id: string, body: object = TEXT) =>
	send("POST", `/articles/${id}/publish`, body);
const read = (id: string) => send("GET", `/articles/${id}`);
const edit = (id: string) => send("GET", `/articles/${id}/draft`);

beforeEach(() => {
	for (const model of [articles, drafts, posts, profiles]) {
		model.rows.length = 0;
	}
	budgets.reset();
	session.viewer = ADA;
	for (const [index, name] of ["Ada", "Ben"].entries()) {
		profiles.rows.push({
			_id: `cc000000000000000000000${index + 1}`,
			displayName: name,
			handle: name.toLowerCase(),
			isPublic: true,
			userId: `user-${index + 1}`,
		});
	}
});

describe("a draft of an article", () => {
	it("is kept while it is written, once, and only its writer reads it", async () => {
		await save(FIRST, { title: "What" });
		expect((await save(FIRST)).status).toBe(200);
		expect(drafts.rows.length).toBe(1);

		const answer = await edit(FIRST);
		expect(answer.cache).toBe("private, no-store");
		expect(answer.body.article).toEqual({
			...TEXT,
			allowReactions: true,
			id: FIRST,
			published: false,
			savedAt: expect.any(String),
			version: answer.body.article.savedAt,
		});
		const list = await send("GET", "/articles/drafts");
		expect(list.cache).toBe("private, no-store");
		expect(list.body.drafts).toEqual([
			{
				id: FIRST,
				published: false,
				savedAt: expect.any(String),
				title: TEXT.title,
			},
		]);

		session.viewer = BEN;
		expect((await edit(FIRST)).status).toBe(404);
		expect((await send("GET", "/articles/drafts")).body.drafts).toEqual([]);
		await send("DELETE", `/articles/${FIRST}/draft`);
		expect(drafts.rows.length).toBe(1);
		expect((await read(FIRST)).status).toBe(404);
	});

	it("refuses an empty one, a bad id, a cover that is not https and too much text", async () => {
		const refused = [
			await save(FIRST, { markdown: "  ", title: " " }),
			await save("not-an-id"),
			await save(FIRST, { ...TEXT, cover: "http://files.example.test/a.png" }),
			await save(FIRST, { ...TEXT, cover: "javascript:alert(1)" }),
			await save(FIRST, { ...TEXT, title: "a".repeat(121) }),
			await save(FIRST, {
				...TEXT,
				markdown: "a".repeat(ARTICLE_MAX_LENGTH + 1),
			}),
		];
		expect(refused.map((answer) => answer.status)).toEqual([
			400, 400, 400, 400, 400, 400,
		]);
		expect(drafts.rows).toEqual([]);
	});

	it("says so when there is no room, and still saves the drafts there are", async () => {
		for (let index = 0; index < ARTICLE_DRAFT_MAX_COUNT; index++) {
			drafts.rows.push({
				_id: `draft-${index}`,
				articleId: index.toString(16).padStart(24, "b"),
				savedAt: new Date(index),
				title: `Draft ${index}`,
				userId: "user-1",
			});
		}
		expect((await save(FIRST)).status).toBe(409);
		expect((await save("0".padStart(24, "b"))).status).toBe(200);
		expect(drafts.rows.length).toBe(ARTICLE_DRAFT_MAX_COUNT);
	});

	it("stops at the hourly limit", async () => {
		const statuses: number[] = [];
		for (let index = 0; index < 121; index++) {
			statuses.push((await save(FIRST)).status);
		}
		expect(statuses.slice(0, 120).every((status) => status === 200)).toBe(true);
		expect(statuses.at(-1)).toBe(429);
	});

	it("asks a visitor to sign in", async () => {
		session.viewer = null;
		const answers = [
			await send("GET", "/articles/drafts"),
			await edit(FIRST),
			await save(FIRST),
			await send("DELETE", `/articles/${FIRST}/draft`),
			await publish(FIRST),
		];
		expect(answers.map((answer) => answer.status)).toEqual([
			401, 401, 401, 401, 401,
		]);
	});
});

describe("publishing an article", () => {
	it("makes one post with the card, and the page has the text", async () => {
		await save(FIRST);
		expect((await publish(FIRST)).status).toBe(201);
		expect(drafts.rows).toEqual([]);

		session.viewer = null;
		const page = await read(FIRST);
		expect(page.status).toBe(200);
		expect(page.body.markdown).toBe(TEXT.markdown);
		expect(page.body.thread.post).toMatchObject({
			article: {
				cover: TEXT.cover,
				excerpt: "We wrote a lot and shipped it.",
				readingMinutes: 1,
				title: TEXT.title,
			},
			author: { handle: "ada", name: "Ada" },
			body: `${TEXT.title}\n\nWe wrote a lot and shipped it.`,
			id: FIRST,
			type: "discussion",
		});
		expect(page.text).not.toContain("user-1");

		const feed = await send("GET", "/feed");
		expect(feed.body.items).toHaveLength(1);
		expect(feed.body.items[0].article.title).toBe(TEXT.title);
		expect(feed.text).not.toContain("Day one");
	});

	it("is safe to send twice", async () => {
		await publish(FIRST);
		const again = await publish(FIRST);
		expect(again.status).toBe(200);
		expect(again.body.outcome).toBe("unchanged");
		expect(posts.rows).toHaveLength(1);
		expect(articles.rows).toHaveLength(1);
		expect((await read(FIRST)).body.thread.post.article.editedAt).toBe(
			undefined
		);
	});

	it("needs a title, a text and a public profile", async () => {
		expect((await publish(FIRST, { ...TEXT, title: " " })).status).toBe(400);
		expect((await publish(FIRST, { ...TEXT, markdown: "\n" })).status).toBe(
			400
		);
		profiles.rows.length = 0;
		await save(FIRST);
		expect((await publish(FIRST)).status).toBe(409);
		expect(posts.rows).toEqual([]);
		expect(articles.rows).toEqual([]);
		expect(drafts.rows).toHaveLength(1);
	});

	it("counts as a post for the hourly limit", async () => {
		const statuses: number[] = [];
		for (let index = 0; index < 11; index++) {
			const id = index.toString(16).padStart(24, "d");
			statuses.push((await publish(id)).status);
		}
		expect(statuses.filter((status) => status === 201)).toHaveLength(10);
		expect(statuses.at(-1)).toBe(429);
		expect(articles.rows).toHaveLength(10);
	});
});

describe("changing an article that is out", () => {
	it("keeps the changes to the writer until they are published", async () => {
		await publish(FIRST);
		await save(FIRST, { ...TEXT, title: "What we know now" });
		expect((await edit(FIRST)).body.article).toMatchObject({
			published: true,
			title: "What we know now",
		});
		expect((await read(FIRST)).body.thread.post.article.title).toBe(TEXT.title);

		await publish(FIRST, { ...TEXT, title: "What we know now" });
		const { article, body } = (await read(FIRST)).body.thread.post;
		expect(article.title).toBe("What we know now");
		expect(article.editedAt).toEqual(expect.any(String));
		expect(body).toStartWith("What we know now");
		expect(posts.rows).toHaveLength(1);
		expect(drafts.rows).toEqual([]);
	});

	it("opens the published text when there is no draft", async () => {
		await publish(FIRST);
		expect((await edit(FIRST)).body.article).toEqual({
			...TEXT,
			allowReactions: true,
			id: FIRST,
			published: true,
			savedAt: null,
			version: expect.any(String),
		});
	});

	it("is only for its writer", async () => {
		await publish(FIRST);
		session.viewer = BEN;
		const other = { ...TEXT, markdown: "Taken over", title: "Mine now" };
		const answers = [
			await edit(FIRST),
			await save(FIRST, other),
			await publish(FIRST, other),
			await send("DELETE", `/posts/${FIRST}`),
		];
		expect(answers.map((answer) => answer.status)).toEqual([
			404, 404, 404, 404,
		]);
		expect((await read(FIRST)).body.markdown).toBe(TEXT.markdown);
	});

	it("never turns another post into an article", async () => {
		await send("POST", "/feed", { body: "A short post", type: "launch" });
		const id = String(posts.rows[0]?._id);
		expect((await publish(id)).status).toBe(404);
		expect((await save(id)).status).toBe(404);
		expect((await read(id)).status).toBe(404);
		expect(posts.rows[0]?.body).toBe("A short post");
	});

	it("is refused after a moderator hid it, and nobody reads it then", async () => {
		await publish(FIRST);
		Object.assign(posts.rows[0] ?? {}, { status: "hidden" });
		expect((await publish(FIRST, { ...TEXT, title: "Again" })).status).toBe(
			403
		);
		expect((await read(FIRST)).status).toBe(404);
	});

	it("is refused when a moderator hides it at the same moment", async () => {
		await publish(FIRST);
		const write = posts.updateOne;
		posts.updateOne = (...change) => {
			posts.updateOne = write;
			Object.assign(posts.rows[0] ?? {}, { status: "hidden" });
			return write(...change);
		};
		const late = { ...TEXT, markdown: "Something else" };
		expect((await publish(FIRST, late)).status).toBe(403);
		expect(articles.rows[0]?.markdown).toBe(TEXT.markdown);
	});

	it("is hidden with the profile of its writer", async () => {
		await publish(FIRST);
		Object.assign(posts.rows[0] ?? {}, { ownerPublic: false });
		expect((await read(FIRST)).status).toBe(200);
		session.viewer = null;
		expect((await read(FIRST)).status).toBe(404);
	});
});

describe("the same article open in two places", () => {
	const HERE = "ee0000000000000000000001";
	const THERE = "ee0000000000000000000002";
	const from = (editor: string, base = "") =>
		`?editor=${editor}&base=${encodeURIComponent(base)}`;
	const saveFrom = (editor: string, base: string, title: string) =>
		send("PUT", `/articles/${FIRST}/draft${from(editor, base)}`, {
			...TEXT,
			title,
		});
	const publishFrom = (editor: string, base: string, title: string) =>
		send("POST", `/articles/${FIRST}/publish${from(editor, base)}`, {
			...TEXT,
			title,
		});
	/** Two saves in one millisecond would be one version. */
	const later = () => new Promise((done) => setTimeout(done, 2));

	it("never writes over a newer draft the page did not see", async () => {
		const first = await saveFrom(HERE, "", "From here");
		expect(first.status).toBe(200);
		await later();
		const second = await saveFrom(THERE, first.body.savedAt, "From there");
		expect(second.status).toBe(200);

		const answers = [
			await saveFrom(HERE, first.body.savedAt, "Old words"),
			await publishFrom(HERE, first.body.savedAt, "Old words"),
		];
		for (const answer of answers) {
			expect(answer.status).toBe(409);
			expect(answer.body.newer).toMatchObject({
				savedAt: second.body.savedAt,
				title: "From there",
				version: second.body.savedAt,
			});
		}
		expect((await edit(FIRST)).body.article.title).toBe("From there");
		expect(posts.rows).toEqual([]);

		// The writer saw it and keeps their own.
		const kept = await saveFrom(HERE, second.body.savedAt, "Old words");
		expect(kept.status).toBe(200);
		expect((await edit(FIRST)).body.article.title).toBe("Old words");
	});

	it("takes the next save of the same page when an answer got lost", async () => {
		await saveFrom(HERE, "", "One");
		await later();
		expect((await saveFrom(HERE, "", "One, two")).status).toBe(200);
		expect((await publishFrom(HERE, "", "One, two")).status).toBe(201);
		expect((await publishFrom(HERE, "", "One, two")).body.outcome).toBe(
			"unchanged"
		);
	});

	it("never puts an old text over a newer published one", async () => {
		await publish(FIRST);
		const base = (await edit(FIRST)).body.article.version;
		await later();
		expect((await publishFrom(THERE, base, "Second")).body.outcome).toBe(
			"updated"
		);
		const old = await publishFrom(HERE, base, "Third");
		expect(old.status).toBe(409);
		expect(old.body.newer).toMatchObject({
			published: true,
			savedAt: null,
			title: "Second",
		});
		expect((await saveFrom(HERE, base, "Third")).status).toBe(409);
		expect((await read(FIRST)).body.thread.post.article.title).toBe("Second");
		const { version } = old.body.newer;
		expect((await publishFrom(HERE, version, "Third")).status).toBe(200);
	});

	it("does not ask when both have the same words", async () => {
		await saveFrom(HERE, "", "Same");
		await later();
		expect((await saveFrom(THERE, "", "Same")).status).toBe(200);
	});
});

describe("deleting an article", () => {
	it("takes the text, the draft and the post, and leaves the others", async () => {
		await publish(FIRST);
		await publish(SECOND);
		await save(FIRST);
		expect((await send("DELETE", `/posts/${FIRST}`)).status).toBe(200);
		expect((await read(FIRST)).status).toBe(404);
		expect(drafts.rows).toEqual([]);
		expect(articles.rows.map((row) => row._id)).toEqual([SECOND]);
		expect((await read(SECOND)).status).toBe(200);
	});

	it("does not put it out again from an editor that was still open", async () => {
		const editor = "ee0000000000000000000001";
		await publish(FIRST);
		const { version } = (await edit(FIRST)).body.article;
		await send("DELETE", `/posts/${FIRST}`);
		const changes = await send(
			"POST",
			`/articles/${FIRST}/publish?editor=${editor}&base=${encodeURIComponent(version)}&published=1`,
			{ ...TEXT, title: "Changed" }
		);
		expect(changes.status).toBe(404);
		expect([...articles.rows, ...posts.rows]).toEqual([]);
	});

	it("leaves no text when changes are published at the same moment", async () => {
		const changes = { ...TEXT, title: "Changed" };
		const write = posts.updateOne;
		for (const deletedFirst of [true, false]) {
			await publish(FIRST);
			posts.updateOne = async (...change) => {
				posts.updateOne = write;
				const early = deletedFirst ? null : await write(...change);
				await send("DELETE", `/posts/${FIRST}`);
				return early ?? (await write(...change));
			};
			expect((await publish(FIRST, changes)).status).toBe(404);
			expect(articles.rows).toEqual([]);
		}

		// The changes land after the delete took the text, before the post.
		await publish(FIRST);
		const remove = articles.deleteOne;
		articles.deleteOne = async (filter) => {
			articles.deleteOne = remove;
			const removed = await remove(filter);
			expect((await publish(FIRST, changes)).status).toBe(200);
			return removed;
		};
		await send("DELETE", `/posts/${FIRST}`);
		expect([...articles.rows, ...posts.rows]).toEqual([]);
	});

	it("keeps the replies under a mark without the article", async () => {
		await publish(FIRST);
		await send("POST", "/feed", { body: "Good read", replyToId: FIRST });
		await send("DELETE", `/posts/${FIRST}`);
		expect((await read(FIRST)).status).toBe(404);
		expect(articles.rows).toEqual([]);
		const thread = await send("GET", `/posts/${FIRST}`);
		expect(thread.body.post.gone).toBe("deleted");
		expect(thread.text).not.toContain(TEXT.title);
		expect((await publish(FIRST)).status).toBe(404);
	});
});
