import { expect, it, mock } from "bun:test";

const serverFetch = mock(async (_path: string, _init: RequestInit) => ({
	ok: true,
}));
mock.module("@/src/lib/server-api", () => ({ serverFetch }));

const { submitUpdateRequest } = await import("./update-request-actions.ts");

it("posts an update request to the entry route with its reasons and comment", async () => {
	serverFetch.mockClear();
	await submitUpdateRequest({
		kind: "tool",
		slug: "pixel-editor",
		reasons: ["outdated-info", "broken-links"],
		comment: "The download link redirects to an error.",
	});

	expect(serverFetch).toHaveBeenCalledWith(
		"/api/entries/tool/pixel-editor/update-requests",
		{
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				reasons: ["outdated-info", "broken-links"],
				comment: "The download link redirects to an error.",
			}),
		}
	);
});

it("keeps the kind and slug inside their path segments", async () => {
	serverFetch.mockClear();
	await submitUpdateRequest({
		kind: "tool",
		slug: "a/b?c",
		reasons: ["other"],
		comment: "",
	});

	expect(serverFetch.mock.calls[0]?.[0]).toBe(
		"/api/entries/tool/a%2Fb%3Fc/update-requests"
	);
});

it("reports a failed request with its reason, and a generic one for odd failures", async () => {
	serverFetch.mockRejectedValueOnce(new Error("API error 429"));
	expect(
		await submitUpdateRequest({
			kind: "mcp",
			slug: "x",
			reasons: ["other"],
			comment: "",
		})
	).toEqual({ ok: false, error: "API error 429" });

	serverFetch.mockRejectedValueOnce("offline");
	expect(
		await submitUpdateRequest({
			kind: "mcp",
			slug: "x",
			reasons: ["other"],
			comment: "",
		})
	).toEqual({ ok: false, error: "Failed to submit request" });
});
