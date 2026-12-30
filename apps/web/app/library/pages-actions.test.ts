import { beforeEach, expect, it, mock } from "bun:test";
import { ApiError } from "@/src/lib/api-error";

const serverFetch = mock(
	async (_path: string, _init?: RequestInit): Promise<unknown> => ({
		items: [],
		nextBefore: null,
	})
);
mock.module("@/src/lib/server-api", () => ({ serverFetch }));

const { deletePageAction, listPagesAction } = await import(
	"./pages-actions.ts"
);

const ID = "66dd00000000000000000001";

beforeEach(() => {
	serverFetch.mockClear();
});

it("asks for the viewer's pages with the search, kind and cursor", async () => {
	await listPagesAction({ q: "  rust & go ", type: "article", before: ID });
	expect(serverFetch).toHaveBeenCalledWith(
		`/api/me/library/items?limit=50&q=rust+%26+go&type=article&before=${ID}`
	);
});

it("asks for the pages of one folder, and never with an odd id", async () => {
	await listPagesAction({ folderId: ID });
	expect(serverFetch).toHaveBeenLastCalledWith(
		`/api/me/library/items?limit=50&folderId=${ID}`
	);
	await listPagesAction({ folderId: "../admin" });
	expect(serverFetch).toHaveBeenLastCalledWith(
		"/api/me/library/items?limit=50"
	);
});

it("asks for the pages in no folder", async () => {
	await listPagesAction({ folderId: "unsorted" });
	expect(serverFetch).toHaveBeenLastCalledWith(
		"/api/me/library/items?limit=50&folderId=none"
	);
});

it("drops a cursor that is not an id", async () => {
	await listPagesAction({ before: "../admin" });
	expect(serverFetch).toHaveBeenCalledWith("/api/me/library/items?limit=50");
});

it("answers the items or an error the list can show", async () => {
	serverFetch.mockResolvedValueOnce({ items: [{ _id: ID }], nextBefore: null });
	expect(await listPagesAction({})).toEqual({
		ok: true,
		items: [{ _id: ID }] as never,
		nextBefore: null,
	});
	serverFetch.mockRejectedValueOnce(new Error("API error 500"));
	expect(await listPagesAction({})).toMatchObject({ ok: false });
});

it("deletes one page by its id and never sends another path", async () => {
	serverFetch.mockResolvedValueOnce({ ok: true });
	expect(await deletePageAction(ID)).toEqual({ ok: true });
	expect(serverFetch).toHaveBeenCalledWith(`/api/me/library/items/${ID}`, {
		method: "DELETE",
	});
	serverFetch.mockClear();
	expect((await deletePageAction("../../folders")).ok).toBe(false);
	expect(serverFetch).not.toHaveBeenCalled();
});

it("counts a page that is gone already as deleted", async () => {
	const path = `/api/me/library/items/${ID}`;
	serverFetch.mockRejectedValueOnce(
		new ApiError(404, path, { error: "Not found" })
	);
	expect(await deletePageAction(ID)).toEqual({ ok: true });
});

it("reports a refused delete", async () => {
	serverFetch.mockRejectedValueOnce(new Error("API error 503"));
	expect((await deletePageAction(ID)).ok).toBe(false);
});
