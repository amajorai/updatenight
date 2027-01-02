import { expect, it, mock } from "bun:test";

const serverFetch = mock(async (_path: string, _init: RequestInit) => ({}));
mock.module("@/src/lib/server-api", () => ({ serverFetch }));

const {
	createCollectionAction,
	deleteCollectionAction,
	renameCollectionAction,
} = await import("./actions.ts");

it("deletes only the selected saved collection", async () => {
	serverFetch.mockClear();
	await deleteCollectionAction("folder-a");

	expect(serverFetch).toHaveBeenCalledWith(
		"/api/library/collections/folder-a",
		{ method: "DELETE" }
	);
});

it("renames only the selected folder, and says when it did not", async () => {
	serverFetch.mockClear();
	expect(await renameCollectionAction("folder-a", "Work")).toEqual({
		ok: true,
	});
	expect(serverFetch).toHaveBeenCalledWith(
		"/api/library/collections/folder-a",
		{
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ name: "Work" }),
		}
	);

	serverFetch.mockRejectedValueOnce(new Error("API error 404"));
	expect((await renameCollectionAction("folder-a", "Work")).ok).toBe(false);
});

it("preserves API errors so the library UI can keep the folder visible", async () => {
	serverFetch.mockRejectedValueOnce(new Error("API error 503"));

	const result = await deleteCollectionAction("folder-a");

	expect(result).toEqual({ ok: false, error: expect.stringContaining("503") });
});

it("creates a folder and returns only its id and name", async () => {
	serverFetch.mockClear();
	serverFetch.mockResolvedValueOnce([]);
	serverFetch.mockResolvedValueOnce({
		_id: "folder-b",
		name: "Later",
		userId: "u1",
	});

	expect(await createCollectionAction("Later")).toEqual({
		collection: { _id: "folder-b", name: "Later" },
	});
	expect(serverFetch).toHaveBeenCalledWith("/api/library/collections", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ name: "Later" }),
	});
});

it("tells the folder limit of a plan from a folder that failed", async () => {
	serverFetch.mockResolvedValueOnce([]);
	serverFetch.mockRejectedValueOnce(new Error("API error 402"));
	expect(await createCollectionAction("Later")).toEqual({ error: "limit" });

	serverFetch.mockResolvedValueOnce([]);
	serverFetch.mockRejectedValueOnce(new Error("API error 503"));
	expect(await createCollectionAction("Later")).toEqual({
		error: "unavailable",
	});
});

it("gives the folder an earlier try made, and makes no second one", async () => {
	serverFetch.mockClear();
	serverFetch.mockResolvedValueOnce([
		{ _id: "folder-a", name: "Reading" },
		{ _id: "folder-b", name: "Later" },
	]);

	expect(await createCollectionAction(" Later ")).toEqual({
		collection: { _id: "folder-b", name: "Later" },
	});
	expect(serverFetch).toHaveBeenCalledTimes(1);
	expect(serverFetch.mock.calls[0]?.[0]).toBe("/api/library/collections");
});
