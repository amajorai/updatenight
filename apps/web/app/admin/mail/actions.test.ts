import { beforeEach, describe, expect, it, mock } from "bun:test";

interface Call {
	init?: RequestInit;
	path: string;
}

const calls: Call[] = [];
let answer: { body: unknown; status: number } = { status: 200, body: {} };

// Stands in for the API. The real module reads the request of Next.js.
mock.module("@/src/lib/referral/server", () => ({
	referralApi: (path: string, init?: RequestInit) => {
		calls.push({ path, init });
		return Promise.resolve(answer);
	},
	apiErrorText: (body: unknown) => {
		const error = (body as { error?: unknown } | null)?.error;
		return typeof error === "string" && error ? error : null;
	},
}));

const {
	adminMailEnabledAction,
	fetchAdminMailAction,
	removeAdminMailAction,
	saveAdminMailAction,
} = await import("./actions.ts");

const ID = "64f0c0ffee0ddba11c0ffea1";

beforeEach(() => {
	calls.length = 0;
	answer = { status: 200, body: {} };
});

describe("admin mail actions", () => {
	it("count the feature on only when the API says it is configured", async () => {
		answer = { status: 200, body: { configured: true } };
		expect(await adminMailEnabledAction()).toBe(true);

		for (const off of [
			{ status: 503, body: { reason: "mail_not_configured" } },
			{ status: 401, body: { error: "Unauthorized" } },
			{ status: 0, body: null },
			{ status: 200, body: {} },
		]) {
			answer = off;
			expect(await adminMailEnabledAction()).toBe(false);
		}
		expect(calls[0]?.path).toBe("/api/admin/mail/status");
	});

	it("tell the page it is off, broken or ready", async () => {
		answer = { status: 503, body: { reason: "mail_not_configured" } };
		expect(await fetchAdminMailAction()).toEqual({ state: "off" });

		answer = { status: 500, body: null };
		expect(await fetchAdminMailAction()).toEqual({ state: "error" });

		answer = {
			status: 200,
			body: {
				domain: "updatenight.com",
				isOwner: true,
				rows: [],
				viewerId: ID,
			},
		};
		expect(await fetchAdminMailAction()).toMatchObject({
			state: "ready",
			list: { isOwner: true, rows: [], viewerId: ID, cloudflareOk: true },
		});
	});

	it("save and remove only for a well-formed user id", async () => {
		for (const bad of ["", "../status", `${ID}/x`, "x".repeat(24)]) {
			expect((await saveAdminMailAction(bad, "a", "b")).ok).toBe(false);
			expect((await removeAdminMailAction(bad)).ok).toBe(false);
		}
		expect(calls).toEqual([]);

		await saveAdminMailAction(ID, "ada", "ada@gmail.com");
		await removeAdminMailAction(ID);
		expect(calls.map((call) => [call.path, call.init?.method])).toEqual([
			[`/api/admin/mail/${ID}`, "PUT"],
			[`/api/admin/mail/${ID}`, "DELETE"],
		]);
	});

	it("pass the API's reason back", async () => {
		answer = { status: 409, body: { error: "That handle is taken." } };

		expect(await saveAdminMailAction(ID, "ops", "a@gmail.com")).toEqual({
			ok: false,
			error: "That handle is taken.",
		});
	});
});
