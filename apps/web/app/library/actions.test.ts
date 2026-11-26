import { expect, it, mock } from "bun:test";

const serverFetch = mock(async (_path: string, _init: RequestInit) => ({}));
mock.module("@/src/lib/server-api", () => ({ serverFetch }));

const { deleteCollectionAction } = await import("./actions.ts");

it("deletes only the selected saved collection", async () => {
	serverFetch.mockClear();
	await deleteCollectionAction("folder-a");

	expect(serverFetch).toHaveBeenCalledWith(
		"/api/library/collections/folder-a",
		{ method: "DELETE" }
	);
});

it("preserves API errors so the library UI can keep the folder visible", async () => {
	serverFetch.mockRejectedValueOnce(new Error("API error 503"));

	const result = await deleteCollectionAction("folder-a");

	expect(result).toEqual({ ok: false, error: expect.stringContaining("503") });
});
