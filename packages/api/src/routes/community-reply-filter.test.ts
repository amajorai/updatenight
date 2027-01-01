import { beforeEach, describe, expect, it, mock } from "bun:test";
import { appWithViewer } from "../../test-fixtures/test-app.ts";
import { NEWS_ID, threadStore } from "../../test-fixtures/thread-store.ts";
import type { AppEnv } from "../types.ts";

// Which replies of a thread the reader asks for: all of them, those of the
// people they follow, or those the author wrote or answered.

const store = threadStore();
const { follows, posts } = store;

mock.module("@updatenight/db", () => store.database);

const { community } = await import("./community.ts");

type Viewer = AppEnv["Variables"]["user"];
const session = { viewer: null as Viewer };
const app = appWithViewer("/community", community, () => session.viewer);

const ADA = { id: "user-1", email: "ada@example.test", name: "Ada" } as Viewer;
const BEN = { id: "user-2", email: "ben@example.test", name: "Ben" } as Viewer;

async function write(
	as: Viewer,
	body: string,
	where: Record<string, unknown>
): Promise<string> {
	session.viewer = as;
	const response = await app.request("/community/feed", {
		body: JSON.stringify({ body, ...where }),
		headers: { "Content-Type": "application/json" },
		method: "POST",
	});
	expect(response.status).toBe(201);
	return (await response.json()).id;
}

async function read(path: string) {
	const response = await app.request(`/community${path}`);
	expect(response.status).toBe(200);
	return await response.json();
}

interface Listed {
	items: { post: { id: string } }[];
	show: string;
	total: number;
}

const listed = ({ items, show, total }: Listed) => ({
	ids: items.map((item) => item.post.id).sort(),
	show,
	total,
});

/** Ada's post: her own reply, one of Ben's she answered, one she did not. */
async function thread() {
	const root = await write(ADA, "Shipped v1", { type: "launch" });
	const own = await write(ADA, "The notes are up", { replyToId: root });
	const asked = await write(BEN, "Is it free?", { replyToId: root });
	const answer = await write(ADA, "It is", { replyToId: asked });
	const alone = await write(BEN, "Nice", { replyToId: root });
	return { alone, answer, asked, own, root };
}

beforeEach(() => {
	store.reset();
	session.viewer = null;
});

describe("the replies of the author", () => {
	it("are what they wrote and what they answered, in both orders", async () => {
		const { asked, own, root } = await thread();
		session.viewer = null;
		const want = { ids: [asked, own].sort(), show: "author", total: 2 };
		for (const sort of ["top", "newest"]) {
			const page = await read(
				`/posts/${root}/replies?show=author&sort=${sort}`
			);
			expect(listed(page)).toEqual(want);
		}
		// The first page of the post's own page is filtered as well.
		const { replies } = await read(`/posts/${root}?show=author`);
		expect(listed(replies)).toEqual(want);
	});

	it("count and page through what is shown, not the whole thread", async () => {
		const { root } = await thread();
		const first = await read(`/posts/${root}/replies?show=author&limit=1`);
		const second = await read(
			`/posts/${root}/replies?show=author&limit=1&page=2`
		);
		expect([first.total, second.total]).toEqual([2, 2]);
		expect(first.items).toHaveLength(1);
		expect(second.items).toHaveLength(1);
		expect(first.items[0].post.id).not.toBe(second.items[0].post.id);
	});

	it("leave out a reply whose answer the author deleted", async () => {
		const { answer, own, root } = await thread();
		session.viewer = ADA;
		const gone = await app.request(`/community/posts/${answer}`, {
			method: "DELETE",
		});
		expect(gone.ok).toBe(true);
		const page = await read(`/posts/${root}/replies?show=author`);
		expect(listed(page).ids).toEqual([own]);
	});

	it("are those of the reply on the page of a reply", async () => {
		const { asked, root } = await thread();
		const again = await write(BEN, "Thank you", { replyToId: asked });
		const page = await read(`/posts/${asked}/replies?show=author`);
		expect(listed(page)).toEqual({ ids: [again], show: "author", total: 1 });
		expect(posts.rows.find((row) => row._id === again)?.rootId).toBe(root);
	});
});

describe("the replies of people the reader follows", () => {
	it("are theirs only, and none while the reader follows nobody", async () => {
		const { alone, asked, root } = await thread();
		session.viewer = ADA;
		const path = `/posts/${root}/replies?show=following`;
		expect(listed(await read(path))).toEqual({
			ids: [],
			show: "following",
			total: 0,
		});
		follows.rows.push(
			{ followerId: "user-1", targetId: "user-2", targetKind: "person" },
			{ followerId: "user-2", targetId: "user-1", targetKind: "person" }
		);
		expect(listed(await read(path))).toEqual({
			ids: [alone, asked].sort(),
			show: "following",
			total: 2,
		});
	});

	it("work under a news story, and a guest gets every reply", async () => {
		const target = { itemId: NEWS_ID, itemType: "news" };
		const mine = await write(ADA, "Big if true", { target });
		const theirs = await write(BEN, "It is", { target });
		follows.rows.push({
			followerId: "user-1",
			targetId: "user-2",
			targetKind: "person",
		});
		session.viewer = ADA;
		const path = `/items/news/${NEWS_ID}/replies?show=following`;
		expect(listed((await read(path)).replies).ids).toEqual([theirs]);
		session.viewer = null;
		expect(listed((await read(path)).replies)).toEqual({
			ids: [mine, theirs].sort(),
			show: "all",
			total: 2,
		});
	});
});

describe("a choice that is not there", () => {
	it("shows every reply", async () => {
		const { root } = await thread();
		const page = await read(`/posts/${root}/replies?show=friends`);
		expect(listed(page)).toMatchObject({ show: "all", total: 3 });
		await write(BEN, "Hm", { target: { itemId: NEWS_ID, itemType: "news" } });
		// Nobody here wrote the story.
		const story = await read(`/items/news/${NEWS_ID}/replies?show=author`);
		expect(listed(story.replies)).toMatchObject({ show: "all", total: 1 });
	});
});
