import { beforeEach, describe, expect, it, mock } from "bun:test";

let answer: () => Promise<unknown> = async () => ({ saved: [] });
const apiGet = mock((_path: string) => answer());
let write: () => Promise<unknown> = async () => ({});
const apiPut = mock((_path: string) => write());
const apiDelete = mock((_path: string) => write());
mock.module("@/src/lib/api", () => ({ apiDelete, apiGet, apiPut }));

const { forgetLiveState, itemSaves } = await import("./live-state.ts");
const { itemSaveKey, requestItemSave, resetItemSaves, sendItemSave } =
	await import("./item-saves.ts");

const POST = itemSaveKey("post", "66db00000000000000000101");
const STORY = itemSaveKey("news", "66db00000000000000000102");

/** Past the moment rows that ask together share one request. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 60));

/** A write that waits until the test lets it go. */
function heldWrite() {
	let release: () => void = () => undefined;
	let refuse: (error: Error) => void = () => undefined;
	write = () =>
		new Promise((resolve, reject) => {
			release = () => resolve({});
			refuse = reject;
		});
	return {
		refuse: () => refuse(new Error("no")),
		release: () => release(),
	};
}

beforeEach(() => {
	forgetLiveState();
	resetItemSaves();
	for (const call of [apiGet, apiPut, apiDelete]) {
		call.mockClear();
	}
	answer = async () => ({ saved: [] });
	write = async () => ({});
});

describe("which posts and stories are saved", () => {
	it("asks once for all the rows on screen", async () => {
		answer = async () => ({ saved: [STORY] });
		requestItemSave(POST);
		requestItemSave(STORY);
		requestItemSave(POST);
		await settle();

		expect(apiGet).toHaveBeenCalledTimes(1);
		expect(decodeURIComponent(apiGet.mock.calls[0]?.[0] ?? "")).toBe(
			`/api/library/items/check?ids=${POST},${STORY}`
		);
		expect(itemSaves.get(POST)).toBe(false);
		expect(itemSaves.get(STORY)).toBe(true);
	});

	it("keeps a press made while the answer was on its way", async () => {
		let release: (value: unknown) => void = () => undefined;
		answer = () =>
			new Promise((resolve) => {
				release = resolve;
			});
		requestItemSave(POST);
		await settle();
		await sendItemSave(POST, true);
		release({ saved: [] });
		await settle();

		expect(itemSaves.get(POST)).toBe(true);
	});

	it("asks again after a failure", async () => {
		answer = () => Promise.reject(new Error("offline"));
		requestItemSave(POST);
		await settle();
		answer = async () => ({ saved: [POST] });
		requestItemSave(POST);
		await settle();

		expect(itemSaves.get(POST)).toBe(true);
	});
});

describe("a press of the bookmark", () => {
	it("shows at once and goes to the item's own address", async () => {
		const held = heldWrite();
		const sent = sendItemSave(POST, true);
		expect(itemSaves.get(POST)).toBe(true);
		held.release();
		await sent;

		expect(apiPut.mock.calls[0]?.[0]).toBe(
			`/api/library/items/${POST.replace(":", "/")}`
		);
		expect(itemSaves.get(POST)).toBe(true);
	});

	it("sends only the last of several quick presses", async () => {
		const held = heldWrite();
		const sent = sendItemSave(POST, true);
		sendItemSave(POST, false);
		sendItemSave(POST, true);
		sendItemSave(POST, false);
		write = async () => ({});
		held.release();
		await sent;

		expect(apiPut).toHaveBeenCalledTimes(1);
		expect(apiDelete).toHaveBeenCalledTimes(1);
		expect(itemSaves.get(POST)).toBe(false);
	});

	it("goes back to what the server holds when it fails", async () => {
		const held = heldWrite();
		const sent = sendItemSave(STORY, true);
		held.refuse();

		await expect(sent).rejects.toThrow("no");
		expect(itemSaves.get(STORY)).toBe(false);
	});
});
