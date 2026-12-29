import {
	afterAll,
	beforeEach,
	describe,
	expect,
	it,
	mock,
	setSystemTime,
} from "bun:test";
import type { Doc } from "@updatenight/db/testing/memory-mongo";
import { memoryId, memoryModel } from "../../test-fixtures/memory-model.ts";
import { fakeBudgetDatabase } from "../../test-fixtures/public-write-budgets.ts";
import { appWithViewer } from "../../test-fixtures/test-app.ts";
import type { AppEnv } from "../types.ts";

// The posting streak of a person's page, read and changed through the routes
// over an in-memory store.

const budgets = fakeBudgetDatabase();
const posts = memoryModel([]);
const profiles = memoryModel([]);

mock.module("@updatenight/db", () => ({
	BuildEvent: memoryModel([]),
	BuilderProfile: profiles,
	CommunityPost: posts,
	connectMongo: budgets.connectMongo,
	Entry: memoryModel([]),
	ItemReaction: memoryModel([]),
	News: memoryModel([]),
	Report: memoryModel([]),
	ShowcaseProject: memoryModel([]),
	View: budgets.View,
}));

const { community } = await import("../routes/community.ts");

type Viewer = AppEnv["Variables"]["user"];
const ADA = { id: "user-1", email: "ada@example.test", name: "Ada" } as Viewer;
const BEN = { id: "user-2", email: "ben@example.test", name: "Ben" } as Viewer;
const session = { viewer: null as Viewer };
const app = appWithViewer("/community", community, () => session.viewer);

/** Stores one of Ada's posts and answers its id. */
function posted(at: string, fields: Doc = {}): string {
	const id = memoryId();
	posts.rows.push({
		_id: id,
		authorHandle: "ada",
		authorId: "user-1",
		authorName: "Ada",
		body: "Shipped",
		createdAt: new Date(at),
		deletedAt: null,
		likedBy: [],
		ownerPublic: true,
		replyCount: 0,
		replyToId: null,
		rootId: null,
		status: "published",
		tags: [],
		target: null,
		type: "build-update",
		...fields,
	});
	return id;
}

async function streak() {
	const response = await app.request("/community/people/ada");
	expect(response.status).toBe(200);
	return (await response.json()).streak;
}

const remove = (id: string) =>
	app.request(`/community/posts/${id}`, { method: "DELETE" });

beforeEach(() => {
	setSystemTime(new Date("2026-06-10T12:00:00.000Z"));
	budgets.reset();
	session.viewer = null;
	posts.rows.length = 0;
	profiles.rows.length = 0;
	profiles.rows.push({
		_id: memoryId(),
		displayName: "Ada",
		handle: "ada",
		isPublic: true,
		skills: [],
		userId: "user-1",
	});
});

afterAll(() => {
	setSystemTime();
});

describe("the posting streak of a profile", () => {
	it("is 0 with no posts", async () => {
		expect(await streak()).toEqual({
			current: 0,
			longest: 0,
			postedToday: false,
		});
	});

	it("counts UTC days in a row once each, and keeps the longest run", async () => {
		posted("2026-06-10T00:00:00.000Z");
		posted("2026-06-09T23:59:59.999Z");
		posted("2026-06-09T08:00:00.000Z");
		for (const day of ["01", "02", "03", "04"]) {
			posted(`2026-05-${day}T10:00:00.000Z`);
		}

		expect(await streak()).toEqual({
			current: 2,
			longest: 4,
			postedToday: true,
		});
	});

	it("lasts until the end of the day after the last post", async () => {
		posted("2026-06-08T10:00:00.000Z");
		posted("2026-06-09T00:30:00.000Z");
		setSystemTime(new Date("2026-06-10T23:59:59.000Z"));
		expect(await streak()).toEqual({
			current: 2,
			longest: 2,
			postedToday: false,
		});

		setSystemTime(new Date("2026-06-11T00:00:00.000Z"));
		expect(await streak()).toMatchObject({ current: 0, longest: 2 });
	});

	it("leaves out replies, deleted and hidden posts, and other people's", async () => {
		posted("2026-06-10T10:00:00.000Z");
		posted("2026-06-09T10:00:00.000Z", { type: "reply" });
		posted("2026-06-09T10:00:00.000Z", { deletedAt: new Date() });
		posted("2026-06-09T10:00:00.000Z", { status: "hidden" });
		posted("2026-06-09T10:00:00.000Z", { ownerPublic: false });
		posted("2026-06-09T10:00:00.000Z", { authorId: "user-2" });

		expect(await streak()).toMatchObject({ current: 1, longest: 1 });
	});

	it("gets shorter when the only post of a day is deleted", async () => {
		posted("2026-06-08T10:00:00.000Z");
		const yesterday = posted("2026-06-09T10:00:00.000Z");
		const morning = posted("2026-06-10T09:00:00.000Z");
		posted("2026-06-10T10:00:00.000Z");
		expect(await streak()).toMatchObject({ current: 3, longest: 3 });

		// Only its author can delete a post.
		expect((await remove(yesterday)).status).toBe(401);
		session.viewer = BEN;
		expect((await remove(yesterday)).status).toBe(404);
		expect(await streak()).toMatchObject({ current: 3 });

		session.viewer = ADA;
		// The day still has another post.
		expect((await remove(morning)).ok).toBe(true);
		expect(await streak()).toMatchObject({ current: 3 });
		// A post with replies stays as a deleted mark, which does not count.
		posted("2026-06-10T11:00:00.000Z", {
			authorId: "user-2",
			replyToId: yesterday,
			rootId: yesterday,
			type: "reply",
		});
		expect((await remove(yesterday)).ok).toBe(true);
		expect(await streak()).toEqual({
			current: 1,
			longest: 1,
			postedToday: true,
		});
	});
});
