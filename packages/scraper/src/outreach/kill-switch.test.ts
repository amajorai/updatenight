import { describe, expect, it } from "bun:test";
import { hashEmail, maskEmail } from "./address.ts";
import { outreachConfigFromEnv } from "./config.ts";
import { sendApprovedReply } from "./inbox-reply.ts";
import {
	guardProvider,
	KILL_SWITCH_REASON,
	KillSwitchError,
	killSwitchReason,
	NOT_APPROVED_REASON,
} from "./kill-switch.ts";
import {
	FIXED_NOW,
	newTarget,
	recordingProvider,
	sendDeps,
	USESEND_TEST_ENV,
	untouchedDirectory,
} from "./memory-fixtures.ts";
import { createMemoryOutreachStore } from "./memory-store.ts";
import { runSendTick } from "./run-send.ts";
import type { OutreachStore } from "./store.ts";

const APPROVED_ENV = { ...USESEND_TEST_ENV, OUTREACH_SENDING_APPROVED: "true" };
const PROSPECT = "founder@example-labs.dev";

const testEmail = {
	from: '"Jia Wei, Update Night" <jiawei@hello.updatenight.com>',
	headers: {},
	idempotencyKey: "k",
	inReplyToId: null,
	replyTo: "jiawei@hello.updatenight.com",
	subject: "Hello",
	text: "Hello",
	to: PROSPECT,
};

async function queueProspect(store: OutreachStore) {
	return await store.insertTarget(newTarget(PROSPECT));
}

async function replyFromProspect(store: OutreachStore, targetId: string) {
	return await store.insertReply({
		actions: [],
		category: "yes",
		fromHash: hashEmail(PROSPECT),
		fromMasked: maskEmail(PROSPECT),
		inboundId: "inbound-1",
		messageIdHeader: "<m1@example-labs.dev>",
		receivedAt: FIXED_NOW,
		references: null,
		subject: "Re: Example on Update Night",
		targetId,
		text: "Yes please, list us.",
	});
}

describe("outreach as it ships", () => {
	it("starts with the kill switch on and the first send not approved", async () => {
		const config = outreachConfigFromEnv({});
		const { store } = createMemoryOutreachStore();
		const state = await store.getState();

		expect(config.sendingApproved).toBe(false);
		expect(config.usesend).toBeNull();
		expect(state.sendingEnabled).toBe(false);
		expect(killSwitchReason(config, state)).toBe(NOT_APPROVED_REASON);
	});

	it("treats anything but exactly true as not approved", () => {
		for (const value of ["", "false", "TRUE", "yes", "1", " on "]) {
			const config = outreachConfigFromEnv({
				...USESEND_TEST_ENV,
				OUTREACH_SENDING_APPROVED: value,
			});
			expect(config.sendingApproved).toBe(false);
		}
	});
});

describe("the kill switch blocks every send path", () => {
	it("send tick: nothing goes before the first send is approved", async () => {
		const { deps, memory, provider } = sendDeps(USESEND_TEST_ENV);
		await queueProspect(memory.store);
		// Even with the switch itself off, approval is still missing.
		await memory.store.updateState({ sendingEnabled: true });

		const result = await runSendTick(deps);

		expect(result).toEqual({ sent: false, reason: NOT_APPROVED_REASON });
		expect(provider.sent).toEqual([]);
		expect(memory.messages).toEqual([]);
		expect(memory.targets[0]?.status).toBe("queued");
	});

	it("send tick: nothing goes while the kill switch is on", async () => {
		const { deps, memory, provider } = sendDeps(APPROVED_ENV);
		await queueProspect(memory.store);

		const result = await runSendTick(deps);

		expect(result).toEqual({ sent: false, reason: KILL_SWITCH_REASON });
		expect(provider.sent).toEqual([]);
		expect(memory.messages).toEqual([]);
	});

	it("send tick: a due follow-up waits too", async () => {
		const { deps, memory, provider } = sendDeps(APPROVED_ENV);
		const target = await queueProspect(memory.store);
		await memory.store.updateTarget(target.id, {
			status: "contacted",
			firstSentAt: new Date(FIXED_NOW.getTime() - 10 * 24 * 3600 * 1000),
		});

		const result = await runSendTick(deps);

		expect(result.sent).toBe(false);
		expect(provider.sent).toEqual([]);
	});

	it("send tick: with approval and the switch off, the gate lets it past", async () => {
		const { deps, memory } = sendDeps(APPROVED_ENV, { provider: null });
		await memory.store.updateState({ sendingEnabled: true });

		const result = await runSendTick(deps);

		// The next rule in line answers, so the switch was what blocked above.
		expect(result).toEqual({
			sent: false,
			reason: "useSend secrets are not set",
		});
	});

	it("approved reply: refused before approval and while the switch is on", async () => {
		for (const [env, enabled, reason] of [
			[USESEND_TEST_ENV, true, NOT_APPROVED_REASON],
			[APPROVED_ENV, false, KILL_SWITCH_REASON],
		] as const) {
			const memory = createMemoryOutreachStore({ now: () => FIXED_NOW });
			const provider = recordingProvider();
			const target = await queueProspect(memory.store);
			const reply = await replyFromProspect(memory.store, target.id);
			await memory.store.updateState({ sendingEnabled: enabled });

			const result = await sendApprovedReply(
				{
					config: outreachConfigFromEnv(env),
					directory: untouchedDirectory,
					now: FIXED_NOW,
					provider,
					store: memory.store,
				},
				{ actorId: "admin-1", body: null, replyId: reply.id, templateId: "R2" }
			);

			expect(result).toEqual({ ok: false, reason });
			expect(provider.sent).toEqual([]);
			expect(memory.messages).toEqual([]);
			expect(memory.replies[0]?.answeredAt).toBeNull();
		}
	});

	it("provider guard: refuses without calling useSend while sending is off", async () => {
		for (const [env, enabled] of [
			[{}, false],
			[{}, true],
			[APPROVED_ENV, false],
		] as const) {
			const memory = createMemoryOutreachStore();
			await memory.store.updateState({ sendingEnabled: enabled });
			const inner = recordingProvider();
			const guarded = guardProvider(inner, {
				config: outreachConfigFromEnv(env),
				store: memory.store,
			});

			await expect(guarded.send(testEmail)).rejects.toBeInstanceOf(
				KillSwitchError
			);
			expect(inner.sent).toEqual([]);
		}
	});

	it("provider guard: reads the switch on every send, not once", async () => {
		const memory = createMemoryOutreachStore();
		await memory.store.updateState({ sendingEnabled: true });
		const inner = recordingProvider();
		const guarded = guardProvider(inner, {
			config: outreachConfigFromEnv(APPROVED_ENV),
			store: memory.store,
		});

		await guarded.send(testEmail);
		await memory.store.updateState({ sendingEnabled: false });
		await expect(guarded.send(testEmail)).rejects.toBeInstanceOf(
			KillSwitchError
		);

		expect(inner.sent).toHaveLength(1);
	});
});
