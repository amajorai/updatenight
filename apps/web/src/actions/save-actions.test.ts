import { beforeEach, describe, expect, it, mock } from "bun:test";

const apiDelete = mock(async (_path: string) => ({ ok: true }));
const apiGet = mock(async (_path: string) => ({}));
const apiPatch = mock(async (_path: string, _body: unknown) => ({}));
const apiPost = mock(async (_path: string, _body: unknown) => ({}));
mock.module("@/src/lib/api", () => ({ apiDelete, apiGet, apiPatch, apiPost }));

const { updateSaveCollections } = await import("./save-actions.ts");

beforeEach(() => {
	apiPatch.mockClear();
});

describe("saved collection action", () => {
	it("reports a successful persisted folder selection", async () => {
		const result = await updateSaveCollections({
			saveId: "save-1",
			collectionIds: ["folder-a", "folder-b"],
		});

		expect(apiPatch).toHaveBeenCalledWith("/api/library/saves/save-1", {
			collectionIds: ["folder-a", "folder-b"],
		});
		expect(result).toEqual({ ok: true });
	});

	it("reports a failed save so the UI can restore its previous selection", async () => {
		apiPatch.mockRejectedValueOnce(new Error("API unavailable"));
		const result = await updateSaveCollections({
			saveId: "save-1",
			collectionIds: ["folder-b"],
		});

		expect(result).toEqual({ ok: false });
	});
});
