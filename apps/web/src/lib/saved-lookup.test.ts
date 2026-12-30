import { beforeEach, describe, expect, it, mock } from "bun:test";

let answer: () => Promise<unknown> = async () => ({ saves: [] });
const apiGet = mock((_path: string) => answer());
mock.module("@/src/lib/api", () => ({ apiGet }));

const { entrySaves, forgetLiveState } = await import("./live-state.ts");
const { requestSaved, resetSavedLookup } = await import("./saved-lookup.ts");

const TOOL = "66db00000000000000000101";
const SKILL = "66db00000000000000000102";
const NOT_SAVED = { collectionIds: [], saved: false, saveId: null };

/** Past the moment cards that ask together share one request. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 60));

/** An answer that waits until the test lets it go. */
function heldAnswer(): (value: unknown) => void {
	let release: (value: unknown) => void = () => undefined;
	answer = () =>
		new Promise((resolve) => {
			release = resolve;
		});
	return (value) => release(value);
}

beforeEach(() => {
	forgetLiveState();
	resetSavedLookup();
	apiGet.mockClear();
	answer = async () => ({ saves: [] });
});

describe("the saved state of cards after a reload", () => {
	it("asks once for all the cards on screen, and fills the saved ones", async () => {
		answer = async () => ({
			saves: [{ collectionIds: ["f1"], entryId: TOOL, saveId: "save-1" }],
		});
		requestSaved(TOOL);
		requestSaved(SKILL);
		requestSaved(TOOL);
		await settle();

		expect(apiGet).toHaveBeenCalledTimes(1);
		expect(decodeURIComponent(apiGet.mock.calls[0]?.[0] ?? "")).toBe(
			`/api/library/saves/check?entryIds=${TOOL},${SKILL}`
		);
		expect(entrySaves.get(TOOL)).toEqual({
			collectionIds: ["f1"],
			saved: true,
			saveId: "save-1",
		});
		expect(entrySaves.get(SKILL)).toEqual(NOT_SAVED);

		requestSaved(TOOL);
		await settle();
		expect(apiGet).toHaveBeenCalledTimes(1);
	});

	it("splits a very long list into requests of 60", async () => {
		for (let index = 0; index < 61; index += 1) {
			requestSaved(`entry-${index}`);
		}
		await settle();

		expect(apiGet).toHaveBeenCalledTimes(2);
	});

	it("keeps a save made while the answer was on its way", async () => {
		const release = heldAnswer();
		requestSaved(TOOL);
		await settle();
		const mine = { collectionIds: [], saved: true, saveId: "save-2" };
		entrySaves.set(TOOL, mine);
		release({ saves: [] });
		await settle();

		expect(entrySaves.get(TOOL)).toEqual(mine);
	});

	it("asks again after a failed request, and after an answer it can not read", async () => {
		answer = () => Promise.reject(new Error("offline"));
		requestSaved(TOOL);
		await settle();
		expect(entrySaves.get(TOOL)).toBeUndefined();

		answer = async () => ({ saved: false });
		requestSaved(TOOL);
		await settle();
		expect(entrySaves.get(TOOL)).toBeUndefined();

		answer = async () => ({ saves: [] });
		requestSaved(TOOL);
		await settle();
		expect(apiGet).toHaveBeenCalledTimes(3);
		expect(entrySaves.get(TOOL)).toEqual(NOT_SAVED);
	});

	it("drops an answer that comes after a sign-out", async () => {
		const release = heldAnswer();
		requestSaved(TOOL);
		await settle();
		forgetLiveState();
		resetSavedLookup();
		release({ saves: [{ entryId: TOOL, saveId: "save-1" }] });
		await settle();

		expect(entrySaves.get(TOOL)).toBeUndefined();
	});
});
