import { expect, it, mock } from "bun:test";

const serverFetch = mock(async (_path: string, _init: RequestInit) => ({}));
mock.module("@/src/lib/server-api", () => ({ serverFetch }));

const { updateProfileAction } = await import("./profile-actions.ts");

it("updates the Better Auth name and username fields together", async () => {
	serverFetch.mockClear();
	await updateProfileAction({ name: "Ada Lovelace", username: "ada" });

	expect(serverFetch).toHaveBeenCalledWith("/api/auth/update-user", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ name: "Ada Lovelace", username: "ada" }),
	});
});
