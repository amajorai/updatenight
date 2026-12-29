import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import { savedEnv } from "@updatenight/config/testing/saved-env";

// A verified billing event has the job look at the member's place in the
// private Discord group. The event is handled the same while the group is off.

const handleWebhook = mock((_request: Request) => Promise.resolve());
const updateOne = mock((..._args: unknown[]) =>
	Promise.resolve({ matchedCount: 1 })
);

mock.module("@updatenight/payments", () => ({
	handleWebhook,
	validatePolarWebhook: () => undefined,
}));
mock.module("@updatenight/db", () => ({ ProDiscordSeat: { updateOne } }));
mock.module("../lib/quota.ts", () => ({
	getOrCreatePersonalOrg: async () => "personal-org-1",
	getQuotaUsage: async () => ({}),
	getUserTier: async () => "free",
}));

const { billing } = await import("./billing.ts");

const SETTINGS: Record<string, string> = {
	CORS_ORIGIN: "https://updatenight.example",
	DISCORD_PRO_BOT_TOKEN: "bot-token",
	DISCORD_PRO_CLIENT_ID: "111111111111111111",
	DISCORD_PRO_CLIENT_SECRET: "s".repeat(32),
	DISCORD_PRO_ENABLED: "true",
	DISCORD_PRO_GUILD_ID: "222222222222222222",
	DISCORD_PRO_ROLE_ID: "333333333333333333",
	POLAR_WEBHOOK_SECRET: "test-webhook-secret",
};
const env = savedEnv(...Object.keys(SETTINGS));

beforeEach(() => {
	Object.assign(process.env, SETTINGS);
	handleWebhook.mockClear();
	updateOne.mockClear();
});
afterEach(env.restore);

function deliver() {
	return billing.request("/webhook", {
		body: JSON.stringify({
			data: { customer: { external_id: "ada" } },
			type: "subscription.revoked",
		}),
		method: "POST",
	});
}

describe("a billing event and the Discord group", () => {
	it("marks the member's place as due", async () => {
		expect((await deliver()).status).toBe(200);
		expect(updateOne).toHaveBeenCalledTimes(1);
		expect(updateOne.mock.calls[0]?.[0]).toMatchObject({ userId: "ada" });
	});

	it("touches no place while the group is off", async () => {
		process.env.DISCORD_PRO_ENABLED = "false";
		expect((await deliver()).status).toBe(200);
		expect(updateOne).not.toHaveBeenCalled();
	});

	it("touches no place after a rejected event", async () => {
		handleWebhook.mockImplementationOnce(() =>
			Promise.reject(new Error("rejected"))
		);
		expect((await deliver()).status).toBe(400);
		expect(updateOne).not.toHaveBeenCalled();
	});
});
