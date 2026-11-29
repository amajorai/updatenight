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
	approveReferralAction,
	fetchAdminReferralsAction,
	rejectReferralAction,
} = await import("./actions.ts");

const ID = "64f0c0ffee0ddba11c0ffea1";
const BAD_IDS = [
	"",
	"1",
	"../users/64f0c0ffee0ddba11c0ffea1",
	"64f0c0ffee0ddba11c0ffea1/approve",
	"64f0c0ffee0ddba11c0ffea1?x=1",
	"64f0c0ffee0ddba11c0ffeg1",
];

beforeEach(() => {
	calls.length = 0;
	answer = { status: 200, body: {} };
});

describe("fetchAdminReferralsAction", () => {
	it("reads the list and the state of the reward switch", async () => {
		answer = {
			status: 200,
			body: { rewardsEnabled: false, due: 2, items: [{ id: ID }] },
		};
		const list = await fetchAdminReferralsAction();
		expect(calls.map((call) => call.path)).toEqual(["/api/admin/referrals"]);
		expect(list.loaded).toBe(true);
		expect(list.rewardsEnabled).toBe(false);
		expect(list.due).toBe(2);
		expect(list.items).toHaveLength(1);
	});

	it("filters by a known status only", async () => {
		await fetchAdminReferralsAction("qualified");
		await fetchAdminReferralsAction("qualified&limit=100000");
		await fetchAdminReferralsAction("../users");
		expect(calls.map((call) => call.path)).toEqual([
			"/api/admin/referrals?status=qualified",
			"/api/admin/referrals",
			"/api/admin/referrals",
		]);
	});

	it("shows an empty, switched-off list when the API refuses", async () => {
		for (const status of [0, 401, 403, 500]) {
			answer = { status, body: { rewardsEnabled: true, items: [{ id: ID }] } };
			expect(await fetchAdminReferralsAction()).toEqual({
				due: 0,
				items: [],
				loaded: false,
				rewardsEnabled: false,
			});
		}
	});

	it("treats the switch as off unless the API says true", async () => {
		for (const value of [undefined, "true", 1, null]) {
			answer = { status: 200, body: { rewardsEnabled: value, items: [] } };
			expect((await fetchAdminReferralsAction()).rewardsEnabled).toBe(false);
		}
	});
});

describe("approveReferralAction", () => {
	it("asks the API to grant one referral", async () => {
		expect(await approveReferralAction(ID)).toEqual({ ok: true });
		expect(calls).toHaveLength(1);
		expect(calls[0]?.path).toBe(`/api/admin/referrals/${ID}/approve`);
		expect(calls[0]?.init?.method).toBe("POST");
		expect(JSON.parse(String(calls[0]?.init?.body))).toEqual({ byHand: false });
	});

	it("passes on a grant that was made by hand", async () => {
		await approveReferralAction(ID, true);
		expect(JSON.parse(String(calls[0]?.init?.body))).toEqual({ byHand: true });
	});

	it("reports the API's reason while rewards are switched off", async () => {
		answer = {
			status: 409,
			body: {
				error:
					"Rewards are switched off. Nothing is granted until REFERRAL_REWARDS_ENABLED is true.",
				reason: "disabled",
			},
		};
		const result = await approveReferralAction(ID);
		expect(result.ok).toBe(false);
		expect(result.error).toContain("Rewards are switched off");
	});

	it("is not ok for any answer but 200", async () => {
		for (const status of [0, 401, 403, 404, 409, 500]) {
			answer = { status, body: null };
			expect(await approveReferralAction(ID)).toEqual({
				ok: false,
				error: "The reward was not granted.",
			});
		}
	});

	it("never calls the API with something that is not an id", async () => {
		for (const id of BAD_IDS) {
			expect((await approveReferralAction(id)).ok).toBe(false);
		}
		expect(calls).toEqual([]);
	});
});

describe("rejectReferralAction", () => {
	it("asks the API to reject one referral", async () => {
		expect(await rejectReferralAction(ID)).toEqual({ ok: true });
		expect(calls.map((call) => [call.path, call.init?.method])).toEqual([
			[`/api/admin/referrals/${ID}/reject`, "POST"],
		]);
	});

	it("reports a refusal", async () => {
		answer = {
			status: 409,
			body: { error: "Only a pending or qualified referral can be rejected." },
		};
		expect(await rejectReferralAction(ID)).toEqual({
			ok: false,
			error: "Only a pending or qualified referral can be rejected.",
		});
	});

	it("never calls the API with something that is not an id", async () => {
		for (const id of BAD_IDS) {
			expect((await rejectReferralAction(id)).ok).toBe(false);
		}
		expect(calls).toEqual([]);
	});
});
