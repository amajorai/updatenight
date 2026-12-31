import { beforeEach, describe, expect, it, mock } from "bun:test";
import {
	ADA,
	historyStore,
	MODERATOR,
} from "../../../test-fixtures/history-store.ts";

// What the automatic check reads of a post that was edited: also the versions
// that readers can still open, and none that only moderators see.

const store = historyStore();

mock.module("@aws-sdk/client-s3", () => store.storage.s3Module);
mock.module("@updatenight/db", () => store.db);
mock.module("@updatenight/env/server", () => ({ env: store.storage.env }));

const { postCheckStore } = await import("./store.ts");
const { savePostChange } = await import("../post-history/post-revisions.ts");
const { setVersionRemoved } = await import(
	"../post-history/post-moderation.ts"
);

const change = (id: string, body: string, byStaff = false) =>
	savePostChange({
		by: byStaff ? MODERATOR.id : ADA.id,
		byStaff,
		change: { body },
		where: { _id: id },
	});

async function earlierWords() {
	const [post] = await postCheckStore.recentPosts(new Date(0));
	return post?.earlier?.map(({ body }) => body);
}

beforeEach(() => {
	store.reset();
});

describe("the posts the check reads", () => {
	it("come with what they said before an edit", async () => {
		const id = store.addPost({
			attachments: [{ alt: "Desk", height: 3, id: "a", url: "u", width: 4 }],
			updatedAt: new Date(),
		});
		expect(await earlierWords()).toEqual([]);

		await change(id, "Second words");
		await change(id, "Third words");

		const [post] = await postCheckStore.recentPosts(new Date(0));
		expect(post).toMatchObject({ body: "Third words", id });
		expect(post?.earlier).toEqual([
			{ alts: ["Desk"], body: "First words", tags: ["ship"] },
			{ alts: ["Desk"], body: "Second words", tags: ["ship"] },
		]);
	});

	it("wait since their words changed, not since the last like", async () => {
		const createdAt = new Date(Date.now() - 3_600_000);
		const id = store.addPost({ createdAt, updatedAt: new Date() });
		const waitsSince = async () =>
			(await postCheckStore.recentPosts(new Date(0)))[0]?.changedAt;
		expect(await waitsSince()).toEqual(createdAt);
		await change(id, "Second words");
		expect(Number(await waitsSince())).toBeGreaterThan(createdAt.getTime());
	});

	it("leave out what only moderators can read", async () => {
		const id = store.addPost({ updatedAt: new Date() });
		await change(id, "Second words");
		await setVersionRemoved(MODERATOR.id, { postId: id, version: 0 }, true);
		expect(await earlierWords()).toEqual([]);

		await change(id, "Third words");
		expect(await earlierWords()).toEqual(["Second words"]);

		await change(id, "Clean words", true);
		expect(await earlierWords()).toEqual([]);
	});
});
