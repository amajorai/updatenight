import { describe, expect, it, mock } from "bun:test";
import { persistCollectionUpdate } from "./collection-updates.ts";

describe("saved collection mutations", () => {
	it("keeps the new selection after the API confirms it", async () => {
		const update = mock(async () => ({ ok: true }));
		const result = await persistCollectionUpdate({
			previous: ["folder-a"],
			next: ["folder-a", "folder-b"],
			update,
		});

		expect(update).toHaveBeenCalledWith(["folder-a", "folder-b"]);
		expect(result).toEqual({
			collectionIds: ["folder-a", "folder-b"],
			error: false,
		});
	});

	it("rolls back optimistic folder changes when the API rejects them", async () => {
		const update = mock(async () => ({ ok: false }));
		const result = await persistCollectionUpdate({
			previous: ["folder-a"],
			next: ["folder-b"],
			update,
		});

		expect(result).toEqual({ collectionIds: ["folder-a"], error: true });
	});

	it("rolls back optimistic folder changes when the request throws", async () => {
		const update = mock(() => {
			throw new Error("API unavailable");
		});
		const result = await persistCollectionUpdate({
			previous: [],
			next: ["folder-a"],
			update,
		});

		expect(result).toEqual({ collectionIds: [], error: true });
	});
});
