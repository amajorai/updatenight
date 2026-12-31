import { afterAll, beforeEach, describe, expect, it, mock } from "bun:test";
import { ADMIN_SOCIALS_ENV } from "@/src/lib/admin-socials/switch";
import { POST_UNKNOWN } from "./socials-types.ts";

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
	adminSocialsEnabledAction,
	fetchAdminSocialsAction,
	pollTregPairingAction,
	postToSocialsAction,
	removeSocialAccountAction,
	saveSocialAccountAction,
	startSocialLinkAction,
	startTregPairingAction,
} = await import("./actions.ts");

const original = process.env[ADMIN_SOCIALS_ENV];
const STATUS = {
	connected: true,
	tokenSource: "db",
	tokenHint: "treg…9f2a",
	accountEmail: "ops@example.com",
	baseUrl: "https://treg.to",
	orgSlug: "un",
	orgName: "Update Night",
	connectedAt: "2026-12-15T08:00:00.000Z",
	orgs: [{ slug: "un", name: "Update Night" }],
	connections: [],
	connectionsError: null,
	accounts: [],
	dispatches: [],
};

function switchTo(value: string | undefined) {
	if (value === undefined) {
		delete process.env[ADMIN_SOCIALS_ENV];
	} else {
		process.env[ADMIN_SOCIALS_ENV] = value;
	}
}

beforeEach(() => {
	calls.length = 0;
	answer = { status: 200, body: STATUS };
	switchTo("true");
});

afterAll(() => switchTo(original));

describe("admin socials actions", () => {
	it("send nothing while the switch is off", async () => {
		for (const off of [undefined, "", "1", "TRUE", "yes"]) {
			switchTo(off);
			expect(await adminSocialsEnabledAction()).toBe(false);
			expect(await fetchAdminSocialsAction()).toEqual({ state: "off" });
			expect((await startTregPairingAction()).ok).toBe(false);
			expect((await removeSocialAccountAction("acc_1")).ok).toBe(false);
			expect(
				(
					await postToSocialsAction({
						text: "Hello",
						accountIds: ["acc_1"],
						linkUrl: "",
						imageUrl: "",
					})
				).ok
			).toBe(false);
		}
		expect(calls).toEqual([]);
	});

	it("count the page on only when the API serves it", async () => {
		expect(await adminSocialsEnabledAction()).toBe(true);
		for (const off of [
			{ status: 404, body: { error: "Not found" } },
			{ status: 403, body: { error: "Forbidden" } },
			{ status: 0, body: null },
			{ status: 200, body: {} },
		]) {
			answer = off;
			expect(await adminSocialsEnabledAction()).toBe(false);
		}
		expect(calls[0]?.path).toBe("/api/admin/socials");
	});

	it("tell the page it is off, broken or ready", async () => {
		answer = { status: 404, body: null };
		expect(await fetchAdminSocialsAction()).toEqual({ state: "off" });
		answer = { status: 500, body: null };
		expect(await fetchAdminSocialsAction()).toEqual({ state: "error" });
		answer = { status: 200, body: STATUS };
		expect(await fetchAdminSocialsAction()).toMatchObject({
			state: "ready",
			status: { connected: true, teamSlug: "un", tokenSource: "db" },
		});
	});

	it("only open https sign-in pages", async () => {
		answer = {
			status: 200,
			body: { code: "ABCD", loginId: "login-1", url: "javascript:alert(1)" },
		};
		expect((await startTregPairingAction()).ok).toBe(false);
		answer = {
			status: 200,
			body: { code: "ABCD", loginId: "login-1", url: "https://treg.to/cli" },
		};
		expect(await startTregPairingAction()).toEqual({
			ok: true,
			code: "ABCD",
			loginId: "login-1",
			url: "https://treg.to/cli",
		});
		answer = { status: 200, body: { consentUrl: "http://evil.test" } };
		expect((await startSocialLinkAction("x")).ok).toBe(false);
	});

	it("read the pairing state", async () => {
		answer = { status: 200, body: { status: "approved" } };
		expect(await pollTregPairingAction("login-1")).toBe("approved");
		answer = { status: 200, body: { status: "pending" } };
		expect(await pollTregPairingAction("login-1")).toBe("pending");
		answer = { status: 502, body: { error: "Treg is down" } };
		expect(await pollTregPairingAction("login-1")).toBe("failed");
		expect(await pollTregPairingAction("../x y")).toBe("expired");
	});

	it("save and remove only well-formed accounts", async () => {
		const input = {
			platform: "x" as const,
			label: "Update Night on X",
			handle: "@updatenight",
			resourceRef: "",
			tregConnectionId: 7,
			enabled: true,
			defaultSuffix: "",
			maxLength: 280,
		};
		expect((await saveSocialAccountAction(input, "../auth")).ok).toBe(false);
		expect((await removeSocialAccountAction("a/b")).ok).toBe(false);
		expect(calls).toEqual([]);

		await saveSocialAccountAction(input, null);
		await saveSocialAccountAction(input, "acc_1");
		await removeSocialAccountAction("acc_1");
		expect(calls.map((call) => [call.path, call.init?.method])).toEqual([
			["/api/admin/socials/accounts", "POST"],
			["/api/admin/socials/accounts/acc_1", "PATCH"],
			["/api/admin/socials/accounts/acc_1", "DELETE"],
		]);
	});

	it("give back the post and each account's result", async () => {
		answer = {
			status: 200,
			body: {
				dispatch: {
					id: "d1",
					text: "Hello",
					linkUrl: null,
					createdAt: "2026-12-15T08:00:00.000Z",
					results: [
						{
							accountId: "acc_1",
							platform: "x",
							label: "X",
							status: "failed",
							error: "Upstream returned HTTP 401",
						},
					],
				},
			},
		};
		const sent = await postToSocialsAction({
			text: " Hello ",
			accountIds: ["acc_1", "../bad"],
			linkUrl: "",
			imageUrl: "",
		});
		expect(sent).toMatchObject({
			ok: true,
			post: { id: "d1", results: [{ status: "failed" }] },
		});
		const body = JSON.parse(String(calls[0]?.init?.body));
		expect(body).toMatchObject({ text: "Hello", accountIds: ["acc_1"] });

		answer = {
			status: 400,
			body: { error: "Sign in to Treg before posting." },
		};
		expect(
			await postToSocialsAction({
				text: "Hello",
				accountIds: ["acc_1"],
				linkUrl: "",
				imageUrl: "",
			})
		).toEqual({ ok: false, error: "Sign in to Treg before posting." });
	});

	it("do not say that nothing was posted when nobody knows", async () => {
		const post = () =>
			postToSocialsAction({
				text: "Hello",
				accountIds: ["acc_1"],
				linkUrl: "",
				imageUrl: "",
			});
		for (const lost of [
			{ status: 0, body: null },
			{ status: 500, body: { error: "internal_error" } },
			{ status: 504, body: null },
			{ status: 200, body: {} },
		]) {
			answer = lost;
			expect(await post()).toEqual({ ok: false, error: POST_UNKNOWN });
		}
		// A refusal is an answer: the API did not post.
		answer = { status: 429, body: null };
		expect(await post()).toEqual({ ok: false, error: "Nothing was posted." });
		answer = { status: 502, body: { error: "Treg is down" } };
		expect(await post()).toEqual({ ok: false, error: "Treg is down" });
	});
});
