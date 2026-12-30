import { beforeEach, describe, expect, it, mock } from "bun:test";
import {
	ADA,
	historyStore,
	MODERATOR,
} from "../../test-fixtures/history-store.ts";
import { withLoggedErrors } from "../../test-fixtures/logged-errors.ts";
import { memoryId } from "../../test-fixtures/memory-model.ts";
import { appWithViewer, jsonInit } from "../../test-fixtures/test-app.ts";

// What an edit of a post keeps: the version before it, also when two edits
// come at once, when a step fails, and when there are very many.

const store = historyStore();

mock.module("@aws-sdk/client-s3", () => store.storage.s3Module);
mock.module("@updatenight/db", () => store.db);
mock.module("@updatenight/env/server", () => ({ env: store.storage.env }));

const { community } = await import("./community.ts");
const { replaceOwnPostContent } = await import("../lib/community-posts.ts");
const { moderatePost, setVersionRemoved } = await import(
	"../lib/post-history/post-moderation.ts"
);
const { publicPostHistory, staffPostHistory } = await import(
	"../lib/post-history/post-history.ts"
);
const { MAX_VERSIONS, savePostChange } = await import(
	"../lib/post-history/post-revisions.ts"
);
const app = appWithViewer("/community", community, () => ADA);

async function edit(id: string, body: string, more: object = {}) {
	const response = await app.request(
		`/community/posts/${id}`,
		jsonInit("PATCH", { body, ...more })
	);
	const text = await response.text();
	return {
		body: text.startsWith("{") ? JSON.parse(text) : null,
		status: response.status,
	};
}

/** An edit that no budget of the member counts. */
const change = (id: string, body: string) =>
	savePostChange({
		by: ADA.id,
		byStaff: false,
		change: { body },
		where: { _id: id },
	});

const openWords = async (id: string) =>
	(await publicPostHistory(id))?.versions.map(
		({ content }) => content?.body ?? null
	);
const allWords = async (id: string) =>
	(await staffPostHistory(id))?.versions.map(({ content }) => content.body);

const uploadRow = (id: string) => ({
	_id: id,
	height: 30,
	key: `posts/user-1/${id}.jpg`,
	postId: null,
	removedAt: null,
	type: "image/jpeg",
	url: `https://files.example.test/${id}.jpg`,
	userId: ADA.id,
	width: 40,
});

beforeEach(() => {
	store.reset();
});

describe("an edit", () => {
	it("keeps the text, tags, photos, editor and time before it", async () => {
		const before = { alt: "Desk", height: 3, id: "a", url: "u", width: 4 };
		const id = store.addPost({ attachments: [before] });

		const answer = await edit(id, "Second words", {
			attachments: [],
			tags: ["launch"],
		});

		expect(answer.body.post.edited).toEqual({ at: expect.any(String) });
		expect(store.revisions.rows).toHaveLength(1);
		expect(store.revisions.rows[0]).toMatchObject({
			at: store.postOf(id)?.createdAt,
			attachments: [before],
			body: "First words",
			by: ADA.id,
			byStaff: false,
			postId: id,
			tags: ["ship"],
			version: 0,
		});
	});

	it("that changes nothing saves nothing", async () => {
		const id = store.addPost();

		const answer = await edit(id, "First words");

		expect(answer.status).toBe(200);
		expect(answer.body.post).not.toHaveProperty("edited");
		expect(store.revisions.rows).toEqual([]);
	});

	it("through an agent of the member joins the history too", async () => {
		const id = store.addPost();
		const first = {
			body: "First words",
			tags: ["ship"],
			type: "discussion" as const,
		};
		const next = { ...first, body: "Agent words", type: "launch" as const };

		expect(await replaceOwnPostContent(ADA.id, id, first, next)).toBe(true);
		// The post does not read `first` any more, so this one is refused.
		expect(await replaceOwnPostContent(ADA.id, id, first, next)).toBe(false);

		const history = await publicPostHistory(id);
		expect(history?.versions.map(({ content }) => content?.type)).toEqual([
			"launch",
			"discussion",
		]);
	});
});

describe("a quick fix within two minutes of posting", () => {
	it("shows no label and no version, but moderators see it", async () => {
		const id = store.addPost({ createdAt: new Date() });

		const answer = await edit(id, "Fixed words");
		await edit(id, "Fixed words again");

		expect(answer.body.post).not.toHaveProperty("edited");
		expect(await openWords(id)).toEqual(["Fixed words again"]);
		const all = await staffPostHistory(id);
		expect(all?.versions.map((row) => row.hiddenFromPublic)).toEqual([
			undefined,
			"quick",
			"quick",
		]);
	});

	it("is what a later edit is compared with, under the time of posting", async () => {
		const id = store.addPost({ createdAt: new Date() });
		await edit(id, "Fixed words");
		const posted = new Date(Date.now() - 121_000);
		Object.assign(store.postOf(id) ?? {}, { createdAt: posted });

		const answer = await edit(id, "Later words");

		expect(answer.body.post).toHaveProperty("edited");
		expect(await openWords(id)).toEqual(["Later words", "Fixed words"]);
		const history = await publicPostHistory(id);
		expect(history?.versions[1]?.at).toBe(posted.toISOString());
	});
});

describe("two edits at the same moment", () => {
	it("both stay when one lands in the middle of the other", async () => {
		const id = store.addPost();
		store.faults.beforeUpdate = () => edit(id, "Words of one");

		const answer = await edit(id, "Words of two");

		expect(answer.status).toBe(200);
		expect(store.postOf(id)?.body).toBe("Words of two");
		expect(await openWords(id)).toEqual([
			"Words of two",
			"Words of one",
			"First words",
		]);
	});

	it("both stay when they are sent together", async () => {
		const id = store.addPost();

		const answers = await Promise.all([
			edit(id, "Words of one"),
			edit(id, "Words of two"),
		]);

		expect(answers.map(({ status }) => status)).toEqual([200, 200]);
		expect((await openWords(id))?.toSorted()).toEqual([
			"First words",
			"Words of one",
			"Words of two",
		]);
	});

	it("leaves the words of a moderator who was first", async () => {
		const id = store.addPost();
		store.faults.beforeUpdate = () =>
			moderatePost(MODERATOR.id, id, { body: "Clean words" });

		const answer = await edit(id, "Author words");

		expect(answer.status).toBe(409);
		expect(answer.body.error).toContain("A moderator edited this");
		expect(await openWords(id)).toEqual(["Clean words", null]);
		expect(await allWords(id)).toEqual(["Clean words", "First words"]);
		expect(store.auditLog.rows).toHaveLength(1);
	});

	it("says so when the post never stops changing, and frees the new photo", async () => {
		const id = store.addPost();
		const photo = memoryId();
		store.uploads.rows.push(uploadRow(photo));
		let count = 0;
		const again = () => {
			count += 1;
			const round = count;
			const row = store.postOf(id) as { edit?: { version: number } };
			row.edit = {
				...(row.edit as object),
				version: (row.edit?.version ?? 0) + 1,
			};
			store.faults.beforeUpdate = again;
			return Promise.resolve(round);
		};
		store.faults.beforeUpdate = again;

		const answer = await edit(id, "Second words", {
			attachments: [{ alt: "", id: photo }],
		});

		expect(answer.status).toBe(409);
		expect(answer.body.error).toContain("Try again");
		expect(count).toBe(5);
		expect(store.postOf(id)?.body).toBe("First words");
		expect(store.uploads.rows[0]?.postId).toBeNull();
	});
});

describe("a step that fails", () => {
	it("leaves the post as it was when the version before can not be saved", async () => {
		const id = store.addPost();
		const photo = memoryId();
		store.uploads.rows.push(uploadRow(photo));
		store.faults.revisionFails = true;

		await withLoggedErrors(async () => {
			const answer = await edit(id, "Second words", {
				attachments: [{ alt: "", id: photo }],
			});
			// The member hears of it, so the edit is not lost in silence.
			expect(answer.status).toBe(500);
		});

		expect(store.postOf(id)).toMatchObject({ body: "First words" });
		expect(store.postOf(id)).not.toHaveProperty("edit");
		expect(store.uploads.rows[0]?.postId).toBeNull();

		store.faults.revisionFails = false;
		expect((await edit(id, "Second words")).status).toBe(200);
		expect(await openWords(id)).toEqual(["Second words", "First words"]);
	});

	it("shows no version twice when the post itself can not be saved", async () => {
		const id = store.addPost();
		store.faults.updateFails = true;

		await withLoggedErrors(async () => {
			expect((await edit(id, "Second words")).status).toBe(500);
		});

		expect(store.postOf(id)?.body).toBe("First words");
		expect(await openWords(id)).toEqual(["First words"]);
		expect(await allWords(id)).toEqual(["First words"]);

		store.faults.updateFails = false;
		await edit(id, "Second words");
		expect(await allWords(id)).toEqual(["Second words", "First words"]);
	});
});

describe("very many edits", () => {
	it("keep the last fifty versions, the first one and those a moderator removed", async () => {
		const id = store.addPost();
		await change(id, "Words 1");
		await change(id, "Words 2");
		await setVersionRemoved(MODERATOR.id, { postId: id, version: 1 }, true);
		const last = MAX_VERSIONS + 20;
		for (let number = 3; number <= last; number += 1) {
			await change(id, `Words ${number}`);
		}

		const all = await staffPostHistory(id);
		const kept = all?.versions.map(({ version }) => version) ?? [];

		expect(all?.dropped).toBe(true);
		expect(kept[0]).toBe(last);
		expect(kept.slice(0, MAX_VERSIONS)).toEqual(
			Array.from({ length: MAX_VERSIONS }, (_, index) => last - index)
		);
		// The removed one and the first.
		expect(kept.slice(MAX_VERSIONS)).toEqual([1, 0]);
		expect((await publicPostHistory(id))?.dropped).toBe(true);
	});
});
