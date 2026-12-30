import { expect, mock } from "bun:test";
import { savedEnv, setEnv } from "@updatenight/config/testing/saved-env";

// The gates every chat route passes before it calls a model: the provider key
// that switches chat on and the chat quota of the plan. Used by the catalog
// chat of the api, the AI stream of apps/server and the docs assistant.

// The answer of a chat route on a server where chat is off.
export const CHAT_UNAVAILABLE = {
	error: "AI chat is not available on this server.",
	reason: "chat_unavailable",
};

// The answer of a chat route when the plan has no chat left.
export const CHAT_QUOTA_EXCEEDED = { error: "quota_exceeded", blurred: true };

// The provider key values that leave chat off: unset, empty and blank.
export const MISSING_KEY_VALUES = [undefined, "", "   "] as const;

// The provider key of a chat route. on() sets the test key, set() any value
// (undefined removes it), restore() puts back the value from before the tests.
export function providerKey(name = "GOOGLE_GENERATIVE_AI_API_KEY") {
	const saved = savedEnv(name);
	return {
		name,
		on: () => setEnv(name, "test-provider-key"),
		set: (value: string | undefined) => setEnv(name, value),
		restore: saved.restore,
	};
}

// A stand-in for the quota module (lib/quota.ts, @updatenight/api/quota):
// every user is on the free plan in the personal org `orgId`, and the chat
// quota allows a call while `state.allowed` is true. Register `module` with
// mock.module and call reset() before each test. expectChatTaken() checks that
// the route asked the quota for a chat of the free plan in `orgId`;
// expectRefused() checks that and the 429 quota answer of a refused route.
export function fakeChatQuota(orgId = "personal-org-1") {
	const state = { allowed: true };
	const module = {
		getUserTier: mock(async (_userId: string) => "free"),
		getOrCreatePersonalOrg: mock(
			async (_userId: string, _name: string | null, _email: string) => orgId
		),
		checkAndConsumeQuota: mock(
			async (_organizationId: string, _tier: string, _kind: string) =>
				state.allowed
		),
		refundQuota: mock(async (_organizationId: string, _kind: string) => {
			// Counted by the mock.
		}),
	};
	const expectChatTaken = () =>
		expect(module.checkAndConsumeQuota).toHaveBeenCalledWith(
			orgId,
			"free",
			"chat"
		);
	return {
		...module,
		module,
		state,
		expectChatTaken,
		async expectRefused(response: Response) {
			expect(response.status).toBe(429);
			expect(await response.json()).toEqual(CHAT_QUOTA_EXCEEDED);
			expectChatTaken();
		},
		reset() {
			state.allowed = true;
			for (const stub of Object.values(module)) {
				stub.mockClear();
			}
		},
	};
}
