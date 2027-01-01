import {
	afterAll,
	beforeEach,
	describe,
	expect,
	it,
	mock,
	spyOn,
} from "bun:test";
import { STORAGE_PUBLIC_URL } from "../../test-fixtures/fake-storage.ts";
import { ADA, BEN, historyStore } from "../../test-fixtures/history-store.ts";
import { memoryId } from "../../test-fixtures/memory-model.ts";

// Photos that no post shows any more: their file leaves its public address,
// is never lost, and comes back with the photo.

const store = historyStore();
const { storage, uploads } = store;
const quiet = spyOn(console, "error").mockImplementation(() => undefined);
afterAll(() => quiet.mockRestore());

mock.module("@aws-sdk/client-s3", () => storage.s3Module);
mock.module("@updatenight/db", () => store.db);
mock.module("@updatenight/env/server", () => ({ env: storage.env }));

const { deleteOwnPost } = await import("./community-posts.ts");
const { editOwnPost } = await import("./community-post-edit.ts");
const { checkWaitingPhotos, findLeftPhotos } = await import(
	"./hidden-photos.ts"
);
const { publicPostHistory, staffPostHistory } = await import(
	"./post-history/post-history.ts"
);

const HIDDEN_KEY = /^hidden\/[0-9a-f-]{36}\.jpg$/;
const LONG_AGO = new Date("2026-12-01T00:00:00Z");

const keyOf = (id: string) => `posts/user-1/${id}.jpg`;
const urlOf = (id: string) => `${STORAGE_PUBLIC_URL}/${keyOf(id)}`;
const shown = (id: string) => ({
	alt: "",
	height: 30,
	id,
	url: urlOf(id),
	width: 40,
});

/** A post of Ada from before photos were hidden, with `count` photos. */
function postWith(count: number) {
	const ids = Array.from({ length: count }, memoryId);
	const post = store.addPost({ attachments: ids.map(shown) });
	for (const id of ids) {
		storage.files.add(keyOf(id));
		uploads.rows.push({
			_id: id,
			createdAt: LONG_AGO,
			height: 30,
			key: keyOf(id),
			postId: post,
			removedAt: null,
			url: urlOf(id),
			userId: ADA.id,
			width: 40,
		});
	}
	return { ids, post };
}

const rowOf = (id: string | undefined) =>
	uploads.rows.find(({ _id }) => _id === id);
const isPublic = (id = "") => storage.files.has(keyOf(id));
const isKept = (id = "") =>
	isPublic(id) || storage.files.has(String(rowOf(id)?.hiddenKey));
const waits = (id: string | undefined) => Boolean(rowOf(id)?.checkSince);
const edit = (post: string, photos: string[], body = "New words") =>
	editOwnPost(ADA.id, post, {
		attachments: photos.map((id) => ({ alt: "", id })),
		body,
	} as Parameters<typeof editOwnPost>[2]);
const article = (id: string, authorId = ADA.id) =>
	store.articles.rows.push({
		_id: memoryId(),
		authorId,
		markdown: `Look:\n\n![The reader](${urlOf(id)})`,
	});

beforeEach(() => {
	store.reset();
});

describe("the photos of a deleted post", () => {
	it("stop being public at once and stay in the storage", async () => {
		const { ids, post } = postWith(2);
		const other = postWith(1);

		expect(await deleteOwnPost(ADA.id, post)).toBe(true);

		for (const id of ids) {
			expect(isPublic(id)).toBe(false);
			expect(isKept(id)).toBe(true);
			expect(rowOf(id)?.hiddenKey).toMatch(HIDDEN_KEY);
			expect(rowOf(id)?.hiddenAt).toBeInstanceOf(Date);
			expect(waits(id)).toBe(false);
		}
		expect(isPublic(other.ids[0])).toBe(true);
	});

	it("stay public when somebody else tries to delete the post", async () => {
		const { ids, post } = postWith(1);

		expect(await deleteOwnPost(BEN.id, post)).toBe(false);

		expect(isPublic(ids[0])).toBe(true);
	});

	it("go with the ones an earlier edit took out", async () => {
		const { ids, post } = postWith(2);
		await edit(post, [ids[0] ?? ""]);
		expect(isPublic(ids[0])).toBe(true);

		await deleteOwnPost(ADA.id, post);

		expect(ids.filter(isPublic)).toEqual([]);
		expect(ids.every(isKept)).toBe(true);
	});

	it("stay public while an article of the member shows them", async () => {
		const { ids, post } = postWith(1);
		const [id = ""] = ids;
		article(id);

		await deleteOwnPost(ADA.id, post);
		expect(isPublic(id)).toBe(true);

		// The article goes, and the next look hides the photo.
		store.articles.rows.length = 0;
		await checkWaitingPhotos();
		expect(isPublic(id)).toBe(false);
		expect(waits(id)).toBe(false);
	});

	it("do not stay public for an article of somebody else", async () => {
		const { ids, post } = postWith(1);
		article(ids[0] ?? "", BEN.id);

		await deleteOwnPost(ADA.id, post);

		expect(isPublic(ids[0])).toBe(false);
	});
});

describe("a photo an edit takes out", () => {
	it("stops being public, and the others stay", async () => {
		const { ids, post } = postWith(2);

		await edit(post, [ids[1] ?? ""]);

		expect(ids.map(isPublic)).toEqual([false, true]);
		expect(ids.some(waits)).toBe(false);
	});

	it("is public again when an edit brings it back", async () => {
		const { ids, post } = postWith(1);
		const [id = ""] = ids;
		await edit(post, []);
		expect(isPublic(id)).toBe(false);

		const back = await edit(post, [id], "Here it is again");

		expect(back.attachments?.[0]?.url).toBe(urlOf(id));
		expect(isPublic(id)).toBe(true);
		expect(rowOf(id)?.hiddenAt).toBeNull();
	});

	it("is not touched by an edit of the words only", async () => {
		const { ids, post } = postWith(1);

		await editOwnPost(ADA.id, post, { body: "New words" } as Parameters<
			typeof editOwnPost
		>[2]);

		expect(isPublic(ids[0])).toBe(true);
		expect(storage.calls).toEqual([]);
	});

	it("is a note in the public history, and a picture for moderators", async () => {
		const { ids, post } = postWith(2);
		const [out = "", stays = ""] = ids;
		await edit(post, [stays]);

		const open = await publicPostHistory(post);
		expect(open?.versions[1]?.content?.attachments).toEqual([
			{ ...shown(out), gone: true, url: "" },
			shown(stays),
		]);
		const staff = await staffPostHistory(post);
		expect(staff?.versions[1]?.content.attachments).toEqual([
			{
				...shown(out),
				url: `${STORAGE_PUBLIC_URL}/${rowOf(out)?.hiddenKey}`,
			},
			shown(stays),
		]);
		expect(JSON.stringify(open)).not.toContain("hidden/");
	});
});

describe("when the storage fails", () => {
	it("the post is deleted anyway, and the next look hides the photo", async () => {
		const { ids, post } = postWith(1);
		const [id = ""] = ids;
		for (const step of ["failCopy", "failDelete"] as const) {
			storage[step] = new Error("storage down");
			if (step === "failCopy") {
				expect(await deleteOwnPost(ADA.id, post)).toBe(true);
				expect(store.postOf(post)).toBeUndefined();
			} else {
				expect(await checkWaitingPhotos()).toEqual({ failed: 1, settled: 0 });
			}
			expect(isPublic(id)).toBe(true);
			expect(waits(id)).toBe(true);
			storage[step] = null;
		}

		expect(await checkWaitingPhotos()).toEqual({ failed: 0, settled: 1 });

		expect(isPublic(id)).toBe(false);
		expect(isKept(id)).toBe(true);
		expect(await checkWaitingPhotos()).toEqual({ failed: 0, settled: 0 });
	});

	it("a change that was not saved hides nothing", async () => {
		const { ids, post } = postWith(1);
		store.faults.updateFails = true;

		await expect(edit(post, [])).rejects.toThrow();
		await checkWaitingPhotos();

		expect(isPublic(ids[0])).toBe(true);
		expect(waits(ids[0])).toBe(false);
	});
});

describe("photos left public by posts deleted before", () => {
	it("are counted, and hidden only when that is asked for", async () => {
		const left = postWith(1);
		const kept = postWith(1);
		store.posts.rows.splice(
			store.posts.rows.findIndex(({ _id }) => _id === left.post),
			1
		);
		const report = { checked: 2, ids: left.ids, left: 1 };

		expect(await findLeftPhotos(false)).toEqual(report);
		await checkWaitingPhotos();
		expect(isPublic(left.ids[0])).toBe(true);

		expect(await findLeftPhotos(true)).toEqual(report);
		await checkWaitingPhotos();
		expect(isPublic(left.ids[0])).toBe(false);
		expect(isPublic(kept.ids[0])).toBe(true);
		expect(await findLeftPhotos(false)).toEqual({
			checked: 1,
			ids: [],
			left: 0,
		});
	});

	it("do not count while their post may still be on its way", async () => {
		const { ids, post } = postWith(1);
		Object.assign(rowOf(ids[0]) ?? {}, { createdAt: new Date() });
		store.posts.rows.splice(
			store.posts.rows.findIndex(({ _id }) => _id === post),
			1
		);

		expect((await findLeftPhotos(false)).left).toBe(0);
	});
});
