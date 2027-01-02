import { beforeEach, describe, expect, mock, test } from "bun:test";

const ID = "66dd00000000000000000a01";
const article = {
	cover: "https://example.com/cover.png",
	id: ID,
	markdown: "The words stay.",
	savedAt: "2027-01-01T10:00:00.000Z",
	title: "Old",
	version: "v7",
};
const apiGet = mock(async (_path: string): Promise<unknown> => ({ article }));
const apiPut = mock(
	async (_path: string, _body: unknown): Promise<unknown> => ({
		savedAt: "2027-01-02T10:00:00.000Z",
	})
);
const nothing = mock(async (): Promise<unknown> => ({}));
mock.module("@/src/lib/api", () => ({
	apiDelete: nothing,
	apiGet,
	apiPatch: nothing,
	apiPost: nothing,
	apiPut,
}));

const { renameDraft } = await import("./rename-draft");

beforeEach(() => {
	apiGet.mockClear();
	apiPut.mockClear();
});

describe("renaming an article draft", () => {
	test("changes only the title, of the text the server has now", async () => {
		expect(await renameDraft(ID, "New")).toBe("2027-01-02T10:00:00.000Z");
		const [path, body] = apiPut.mock.calls[0] ?? [];
		const url = new URL(String(path), "https://example.com");
		expect(url.pathname).toBe(`/api/community/articles/${ID}/draft`);
		expect(url.searchParams.get("base")).toBe("v7");
		expect(body).toEqual({
			allowReactions: true,
			cover: article.cover,
			markdown: article.markdown,
			title: "New",
		});
	});

	test("keeps reactions off", async () => {
		apiGet.mockResolvedValueOnce({
			article: { ...article, allowReactions: false },
		});
		await renameDraft(ID, "New");
		expect(apiPut.mock.calls[0]?.[1]).toMatchObject({ allowReactions: false });
	});

	test("writes nothing when the draft could not be read", async () => {
		apiGet.mockRejectedValueOnce(new Error("API error 404"));
		await expect(renameDraft(ID, "New")).rejects.toThrow("404");
		expect(apiPut).not.toHaveBeenCalled();
	});
});
