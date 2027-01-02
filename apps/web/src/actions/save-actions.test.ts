import { beforeEach, describe, expect, it, mock } from "bun:test";
import { OfflineError } from "@/src/lib/api-error";

const apiDelete = mock(
	async (_path: string): Promise<unknown> => ({
		ok: true,
	})
);
const apiGet = mock(async (_path: string): Promise<unknown> => ({}));
const apiPatch = mock(
	async (_path: string, _body: unknown): Promise<unknown> => ({})
);
const apiPost = mock(
	async (_path: string, _body?: unknown): Promise<unknown> => ({})
);
mock.module("@/src/lib/api", () => ({ apiDelete, apiGet, apiPatch, apiPost }));

const {
	createCollection,
	deleteCollection,
	fetchSaveStatus,
	listCollections,
	renameCollection,
	savedEntryProblem,
	toggleSave,
	updateSaveCollections,
} = await import("./save-actions.ts");

beforeEach(() => {
	apiDelete.mockClear();
	apiGet.mockClear();
	apiPatch.mockClear();
	apiPost.mockClear();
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

describe("renaming a folder", () => {
	it("sends the new name to that folder", async () => {
		expect(
			await renameCollection({ collectionId: "folder-a", name: "Work" })
		).toEqual({ ok: true });
		expect(apiPatch).toHaveBeenCalledWith("/api/library/collections/folder-a", {
			name: "Work",
		});
	});

	it("tells when it did not work, so the old name comes back", async () => {
		apiPatch.mockRejectedValueOnce(new Error("API error 503"));
		expect(
			await renameCollection({ collectionId: "folder-a", name: "Work" })
		).toEqual({ ok: false });
	});
});

describe("save and unsave", () => {
	it("a save returns the new save id and its folders", async () => {
		apiPost.mockResolvedValueOnce({ _id: "save-9", collectionIds: ["f1"] });

		expect(
			await toggleSave({
				entryId: "entry-1",
				action: "save",
				collectionIds: ["f1"],
			})
		).toEqual({ saved: true, saveId: "save-9", collectionIds: ["f1"] });
		expect(apiPost).toHaveBeenCalledWith("/api/library/saves", {
			entryId: "entry-1",
			collectionIds: ["f1"],
		});
	});

	it("a save without an id or folders in the answer still counts as saved", async () => {
		apiPost.mockResolvedValueOnce({});

		expect(await toggleSave({ entryId: "entry-1", action: "save" })).toEqual({
			saved: true,
			saveId: null,
			collectionIds: [],
		});
	});

	it("an unsave removes the save by its id, encoded", async () => {
		expect(
			await toggleSave({
				entryId: "entry-1",
				action: "unsave",
				saveId: "save/9",
			})
		).toEqual({ saved: false, saveId: null, collectionIds: [] });
		expect(apiDelete).toHaveBeenCalledWith("/api/library/saves/save%2F9");
	});

	it("an unsave of a save made offline, with no id yet, removes it by entry", async () => {
		await toggleSave({ entryId: "entry 1", action: "unsave" });

		expect(apiDelete).toHaveBeenCalledWith(
			"/api/library/saves/by-entry/entry%201"
		);
	});

	it("a failed save leaves the entry unsaved and names the reason", async () => {
		const cases = [
			[new OfflineError("/api/library/saves"), "offline"],
			[new Error("API error 401: /api/library/saves"), "sign-in"],
			[new Error("API error 402: /api/library/saves"), "limit"],
			[new Error("API error 500: /api/library/saves"), "unavailable"],
			["not an error", "unavailable"],
		] as const;
		for (const [failure, reason] of cases) {
			apiPost.mockRejectedValueOnce(failure);
			expect(await toggleSave({ entryId: "entry-1", action: "save" })).toEqual({
				saved: false,
				saveId: null,
				collectionIds: [],
				error: reason,
			});
		}
	});

	it("a failed unsave keeps the entry saved under its old id", async () => {
		apiDelete.mockRejectedValueOnce(new Error("API error 401: /x"));
		expect(
			await toggleSave({
				entryId: "entry-1",
				action: "unsave",
				saveId: "save-1",
			})
		).toEqual({
			saved: true,
			saveId: "save-1",
			collectionIds: [],
			error: "sign-in",
		});

		apiDelete.mockRejectedValueOnce(new Error("API error 503: /x"));
		expect(
			await toggleSave({ entryId: "entry-1", action: "unsave" })
		).toMatchObject({ saved: true, saveId: null, error: "unavailable" });
	});
});

describe("save status and folders", () => {
	it("asks for the status of one entry, with its id encoded", async () => {
		apiGet.mockResolvedValueOnce({
			saved: true,
			saveId: "save-1",
			collectionIds: ["f1"],
		});

		expect(await fetchSaveStatus("a&b")).toEqual({
			saved: true,
			saveId: "save-1",
			collectionIds: ["f1"],
		});
		expect(apiGet).toHaveBeenCalledWith(
			"/api/library/saves/check?entryId=a%26b"
		);
	});

	it("reads the short answer for an entry that is not saved", async () => {
		apiGet.mockResolvedValueOnce({ saved: false });

		expect(await fetchSaveStatus("entry-1")).toEqual({
			saved: false,
			saveId: null,
			collectionIds: [],
		});
	});

	it("says why the status of an entry can not be read", async () => {
		apiGet.mockRejectedValueOnce(new Error("API error 500"));

		expect(await fetchSaveStatus("entry-1")).toEqual({
			saved: false,
			saveId: null,
			collectionIds: [],
			error: "unavailable",
		});
	});

	it("tells signed out, no longer saved and could not be read apart", async () => {
		apiGet.mockResolvedValueOnce({ saved: true, saveId: "save-1" });
		expect(savedEntryProblem(await fetchSaveStatus("entry-1"))).toBeNull();

		apiGet.mockResolvedValueOnce({ saved: false });
		expect(savedEntryProblem(await fetchSaveStatus("entry-1"))).toBe("removed");

		const failures = [
			[new Error("API error 401: /x"), "sign-in"],
			[new Error("API error 503: /x"), "unavailable"],
			[new OfflineError("/x"), "offline"],
		] as const;
		for (const [failure, problem] of failures) {
			apiGet.mockRejectedValueOnce(failure);
			expect(savedEntryProblem(await fetchSaveStatus("entry-1"))).toBe(problem);
		}
	});

	it("trying a folder again after a lost answer gives the first one", async () => {
		const made = { _id: "f2", name: "Later" };
		apiGet.mockResolvedValueOnce([]);
		apiPost.mockRejectedValueOnce(new Error("Failed to fetch"));
		expect(await createCollection({ name: "Later" })).toEqual({
			collection: null,
			error: "unavailable",
		});

		apiGet.mockResolvedValueOnce([{ _id: "f1", name: "Reading" }, made]);
		expect(await createCollection({ name: "Later" })).toEqual({
			collection: made,
		});
		expect(apiPost).toHaveBeenCalledTimes(1);
	});

	it("folder list, create and delete say when they failed", async () => {
		apiGet.mockResolvedValueOnce([{ _id: "f1", name: "Reading" }]);
		expect(await listCollections()).toEqual({
			collections: [{ _id: "f1", name: "Reading" }],
		});
		apiGet.mockRejectedValueOnce(new Error("API error 500"));
		expect(await listCollections()).toEqual({ collections: null });

		apiPost.mockResolvedValueOnce({ _id: "f2", name: "Later" });
		expect(await createCollection({ name: "Later" })).toEqual({
			collection: { _id: "f2", name: "Later" },
		});
		expect(apiPost).toHaveBeenLastCalledWith("/api/library/collections", {
			name: "Later",
		});
		apiPost.mockRejectedValueOnce(new Error("API error 402"));
		expect(await createCollection({ name: "Later" })).toEqual({
			collection: null,
			error: "limit",
		});
		apiPost.mockRejectedValueOnce(new Error("API error 500"));
		expect(await createCollection({ name: "Later" })).toEqual({
			collection: null,
			error: "unavailable",
		});

		expect(await deleteCollection({ collectionId: "f/2" })).toEqual({
			ok: true,
		});
		expect(apiDelete).toHaveBeenLastCalledWith(
			"/api/library/collections/f%2F2"
		);
		apiDelete.mockRejectedValueOnce(new Error("API error 500"));
		expect(await deleteCollection({ collectionId: "f2" })).toEqual({
			ok: false,
		});
	});
});
