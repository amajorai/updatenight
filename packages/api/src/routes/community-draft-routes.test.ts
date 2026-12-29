import { beforeEach, describe, expect, it, mock } from "bun:test";
import { POST_DRAFT_MAX_COUNT } from "@updatenight/types";
import { withLoggedErrors } from "../../test-fixtures/logged-errors.ts";
import { memoryModel } from "../../test-fixtures/memory-model.ts";
import { fakeBudgetDatabase } from "../../test-fixtures/public-write-budgets.ts";
import { appWithViewer, jsonInit } from "../../test-fixtures/test-app.ts";
import type { AppEnv } from "../types.ts";

// Drafts of posts: saved to the account, read only by their writer, gone once
// posted. Followed through an in-memory store.

const budgets = fakeBudgetDatabase();
const drafts = memoryModel([], { photos: [], projectId: null });
const posts = memoryModel([], { likedBy: [], status: "published", tags: [] });
const profiles = memoryModel([]);
const store = { deleteFails: false };

mock.module("@updatenight/db", () => ({
	BuilderProfile: profiles,
	CommunityPost: posts,
	connectMongo: budgets.connectMongo,
	PostDraft: {
		...drafts,
		deleteOne: (filter: unknown) =>
			store.deleteFails
				? Promise.reject(new Error("the store is away: secret text"))
				: drafts.deleteOne(filter),
	},
	ShowcaseProject: memoryModel([]),
	View: budgets.View,
}));

const { community } = await import("./community.ts");
const { savePostDraft } = await import("../lib/community-drafts.ts");

type Viewer = AppEnv["Variables"]["user"];
const ADA = { id: "user-1", email: "ada@example.test", name: "Ada" } as Viewer;
const BEN = { id: "user-2", email: "ben@example.test", name: "Ben" } as Viewer;
const session = { viewer: ADA as Viewer };
const app = appWithViewer("/community", community, () => session.viewer);

const FIRST = "00000000-0000-4000-8000-000000000001";
const SECOND = "00000000-0000-4000-8000-000000000002";
const PHOTO = {
	alt: "The new page",
	id: "photo-1",
	name: "page.png",
	url: "https://files.example.test/photo-1.png",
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
	};
}

function save(key: string, markdown: string, more: object = {}) {
	return send("PUT", `/drafts/${key}`, {
		markdown,
		type: "build-update",
		...more,
	});
}

function addDrafts(count: number) {
	for (let index = 0; index < count; index++) {
		const tail = index.toString().padStart(12, "0");
		drafts.rows.push({
			_id: `draft-${index}`,
			key: `00000000-0000-4000-8000-${tail}`,
			markdown: `Draft ${index}`,
			photos: [],
			projectId: null,
			savedAt: new Date(index),
			type: "discussion",
			userId: "user-1",
		});
	}
}

async function savedTexts(): Promise<string[]> {
	const { body } = await send("GET", "/drafts");
	return body.drafts.map((draft: { markdown: string }) => draft.markdown);
}

beforeEach(() => {
	for (const model of [drafts, posts, profiles]) {
		model.rows.length = 0;
	}
	budgets.reset();
	store.deleteFails = false;
	session.viewer = ADA;
	profiles.rows.push({
		_id: "cc0000000000000000000001",
		displayName: "Ada",
		handle: "ada",
		isPublic: true,
		userId: "user-1",
	});
});

describe("saving a draft", () => {
	it("keeps the text, the photos and the options", async () => {
		const answer = await save(FIRST, "**Half** a thought", {
			photos: [PHOTO],
			projectId: "bb0000000000000000000001",
			type: "launch",
		});

		expect(answer.status).toBe(200);
		expect(answer.body.draft).toEqual({
			key: FIRST,
			markdown: "**Half** a thought",
			photos: [PHOTO],
			projectId: "bb0000000000000000000001",
			savedAt: expect.any(String),
			type: "launch",
		});
		const list = await send("GET", "/drafts");
		expect(list.body.drafts).toEqual([answer.body.draft]);
		expect(list.cache).toBe("private, no-store");
	});

	it("changes the draft when it is saved again, never adds a second", async () => {
		await save(FIRST, "One");
		await save(FIRST, "One");
		await save(FIRST, "One and a bit");

		expect(await savedTexts()).toEqual(["One and a bit"]);
	});

	it("lists the draft saved last first", async () => {
		await save(FIRST, "Old");
		await save(SECOND, "New");
		for (const row of drafts.rows) {
			row.savedAt = new Date(row.key === FIRST ? 1000 : 2000);
		}
		expect(await savedTexts()).toEqual(["New", "Old"]);

		await save(FIRST, "Old, continued");
		expect(await savedTexts()).toEqual(["Old, continued", "New"]);
	});

	it("keeps text that is too long for a post", async () => {
		const answer = await save(FIRST, "a".repeat(9000));
		expect(answer.status).toBe(200);
	});

	it("refuses an empty draft, a bad key and a photo that is not on the web", async () => {
		const refused = [
			await save(FIRST, "   "),
			await save("not-a-key", "Text"),
			await save(FIRST, "Text", {
				photos: [{ ...PHOTO, url: "blob:https://example.test/1" }],
			}),
			await save(FIRST, "a".repeat(10_001)),
			await save(FIRST, "Text", { type: "reply" }),
		];
		expect(refused.map((answer) => answer.status)).toEqual([
			400, 400, 400, 400, 400,
		]);
		expect(drafts.rows).toEqual([]);
	});

	it("says so when there is no room, and still saves the drafts there are", async () => {
		addDrafts(POST_DRAFT_MAX_COUNT);
		const extra = await save("00000000-0000-4000-9000-000000000000", "More");
		expect(extra.status).toBe(409);
		expect(drafts.rows.length).toBe(POST_DRAFT_MAX_COUNT);
		expect((await save(FIRST, "Changed")).status).toBe(200);
	});

	it("keeps the limit when two new drafts want the last place at once", async () => {
		addDrafts(POST_DRAFT_MAX_COUNT - 1);
		const keys = ["new-1", "new-2"];
		const answers = await Promise.all(
			keys.map((key) =>
				savePostDraft("user-1", key, {
					markdown: "Me too",
					photos: [],
					projectId: null,
					type: "discussion",
				})
			)
		);
		const saved = answers.flatMap((draft) => (draft ? [draft.key] : []));

		expect(drafts.rows.length).toBeLessThanOrEqual(POST_DRAFT_MAX_COUNT);
		// Whoever is told "saved" has a draft, and nobody else.
		expect(
			drafts.rows.map((row) => row.key).filter((key) => keys.includes(`${key}`))
		).toEqual(saved);
	});

	it("stops at the hourly limit", async () => {
		const statuses: number[] = [];
		for (let index = 0; index < 121; index++) {
			statuses.push((await save(FIRST, `Take ${index}`)).status);
		}
		expect(statuses.slice(0, 120).every((status) => status === 200)).toBe(true);
		expect(statuses.at(-1)).toBe(429);
		expect(await savedTexts()).toEqual(["Take 119"]);
	});
});

describe("whose draft it is", () => {
	it("shows a draft to its writer only", async () => {
		await save(FIRST, "Only for me");
		session.viewer = BEN;
		expect(await savedTexts()).toEqual([]);
	});

	it("lets nobody change or delete the draft of another member", async () => {
		await save(FIRST, "Only for me");
		session.viewer = BEN;
		await save(FIRST, "Ben's own");
		await send("DELETE", `/drafts/${FIRST}`);
		expect(await savedTexts()).toEqual([]);

		session.viewer = ADA;
		expect(await savedTexts()).toEqual(["Only for me"]);
	});

	it("asks a visitor to sign in", async () => {
		session.viewer = null;
		const answers = [
			await send("GET", "/drafts"),
			await save(FIRST, "Text"),
			await send("DELETE", `/drafts/${FIRST}`),
		];
		expect(answers.map((answer) => answer.status)).toEqual([401, 401, 401]);
		expect(drafts.rows).toEqual([]);
	});
});

describe("a draft that is done", () => {
	it("goes when its writer deletes it, also when asked twice", async () => {
		await save(FIRST, "One");
		await save(SECOND, "Two");
		expect((await send("DELETE", `/drafts/${FIRST}`)).status).toBe(200);
		expect((await send("DELETE", `/drafts/${FIRST}`)).status).toBe(200);
		expect(await savedTexts()).toEqual(["Two"]);
	});

	it("goes once it is posted, and only that one", async () => {
		await save(FIRST, "Shipped it");
		await save(SECOND, "Not yet");
		const answer = await send("POST", "/feed", {
			body: "Shipped it",
			draftKey: FIRST,
			type: "launch",
		});
		expect(answer.status).toBe(201);
		expect(answer.body.draftKept).toBeUndefined();
		expect(await savedTexts()).toEqual(["Not yet"]);
		expect(posts.rows[0]?.draftKey).toBeUndefined();
	});

	it("stays when the post is refused", async () => {
		await save(FIRST, "Shipped it");
		profiles.rows.length = 0;
		const answer = await send("POST", "/feed", {
			body: "Shipped it",
			draftKey: FIRST,
			type: "launch",
		});
		expect(answer.status).toBe(409);
		expect(await savedTexts()).toEqual(["Shipped it"]);
	});

	it("keeps the post and says so when the draft could not be deleted", async () => {
		await save(FIRST, "Shipped it");
		store.deleteFails = true;
		const { lines, result } = await withLoggedErrors(() =>
			send("POST", "/feed", {
				body: "Shipped it",
				draftKey: FIRST,
				type: "launch",
			})
		);
		expect(result.status).toBe(201);
		expect(result.body.draftKept).toBe(true);
		expect(posts.rows.length).toBe(1);
		expect(lines.length).toBe(1);
		expect(lines[0]).not.toContain("secret text");
	});
});
