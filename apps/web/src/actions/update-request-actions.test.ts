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
