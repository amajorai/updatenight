import { describe, expect, it } from "bun:test";
import { verifyNewsletterToken } from "@updatenight/db/newsletter-tokens";
import { hashEmail, maskEmail } from "./address.ts";
import { outreachConfigFromEnv } from "./config.ts";
import { sendApprovedReply } from "./inbox-reply.ts";
import {
	FIXED_NOW,
	newTarget,
	OPT_OUT_TEST_ENV,
	recordingProvider,
	sendDeps,
	USESEND_TEST_ENV,
	untouchedDirectory,
} from "./memory-fixtures.ts";
import { createMemoryOutreachStore } from "./memory-store.ts";
import { OPT_OUT_MISSING_REASON, optOutHeaders } from "./opt-out.ts";
import { classifyReply } from "./reply-classify.ts";
import { runSendTick } from "./run-send.ts";

const PROSPECT = "founder@example-labs.dev";
const TARGET = "b00000000000000000000001";
const APPROVED_ENV = { ...USESEND_TEST_ENV, OUTREACH_SENDING_APPROVED: "true" };
const READY_ENV = { ...APPROVED_ENV, ...OPT_OUT_TEST_ENV };
const LINK_RE =
	/^<https:\/\/api\.example\.test\/api\/outreach\/opt-out\/u\/([^>]+)>, <mailto:jiawei@hello\.updatenight\.com\?subject=no%20thanks>$/;

function targetOfLink(headers: Record<string, string>): string | null {
	const { optOut } = outreachConfigFromEnv(READY_ENV);
	const token = LINK_RE.exec(headers["List-Unsubscribe"] ?? "")?.[1];
	const verdict =
		optOut &&
		verifyNewsletterToken(optOut.keys, token, "outreach-opt-out", FIXED_NOW);
	return verdict?.ok ? verdict.claims.id : null;
}

/** Sends the R4 answer to a reply of a contacted target. */
async function answerReply(env: typeof READY_ENV | typeof APPROVED_ENV) {
	const { store } = createMemoryOutreachStore({ now: () => FIXED_NOW });
	await store.updateState({ sendingEnabled: true });
	const target = await store.insertTarget(newTarget(PROSPECT));
	const reply = await store.insertReply({
		actions: [],
		category: "where-from",
		fromHash: hashEmail(PROSPECT),
		fromMasked: maskEmail(PROSPECT),
		inboundId: "inbound-1",
		messageIdHeader: "<m1@example-labs.dev>",
		receivedAt: FIXED_NOW,
		references: null,
		subject: "Re: Example",
		targetId: target.id,
		text: "Where did you get my address?",
	});
	const provider = recordingProvider();
	const result = await sendApprovedReply(
		{
			config: outreachConfigFromEnv(env),
			directory: untouchedDirectory,
			now: FIXED_NOW,
			provider,
			store,
		},
		{ actorId: "admin", body: null, replyId: reply.id, templateId: "R4" }
	);
	return { provider, result, target };
}

describe("the way out of every outreach mail", () => {
	it("is a signed link with the target in it, and a mail as the second way", () => {
		const headers = optOutHeaders(outreachConfigFromEnv(READY_ENV), TARGET);

		expect(targetOfLink(headers)).toBe(TARGET);
		expect(headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
	});

	it("needs a long enough key and an https address", () => {
		const optOut = (env: Record<string, string>) =>
			outreachConfigFromEnv({ ...OPT_OUT_TEST_ENV, ...env }).optOut;

		expect(optOut({})?.publicApiUrl).toBe("https://api.example.test");
		expect(optOut({ NEWSLETTER_TOKEN_SECRET: "" })).toBeNull();
		expect(optOut({ NEWSLETTER_TOKEN_SECRET: "short" })).toBeNull();
		expect(optOut({ BETTER_AUTH_URL: "" })).toBeNull();
		expect(optOut({ BETTER_AUTH_URL: "http://localhost:3000" })).toBeNull();
		expect(optOut({ BETTER_AUTH_URL: "not an address" })).toBeNull();
	});

	it("stops the send tick when there is no link", async () => {
		const { deps, memory, provider } = sendDeps(APPROVED_ENV);
		await memory.store.updateState({ sendingEnabled: true });

		expect(await runSendTick(deps)).toEqual({
			reason: OPT_OUT_MISSING_REASON,
			sent: false,
		});
		expect(provider.sent).toEqual([]);
	});

	it("is in an approved reply too, and no reply goes without it", async () => {
		const ready = await answerReply(READY_ENV);
		expect(ready.result.ok).toBe(true);
		const headers = ready.provider.sent[0]?.headers ?? {};
		expect(targetOfLink(headers)).toBe(ready.target.id);
		expect(headers["In-Reply-To"]).toBe("<m1@example-labs.dev>");

		const without = await answerReply(APPROVED_ENV);
		expect(without.result).toEqual({
			ok: false,
			reason: OPT_OUT_MISSING_REASON,
		});
		expect(without.provider.sent).toEqual([]);
	});
});

describe("the mail that the mailto address opens", () => {
	const sorted = (subject: string, text = "") =>
		classifyReply({ autoSubmitted: null, fromLocal: "founder", subject, text });

	it("is an opt-out by its subject alone", () => {
		expect(sorted("no thanks")).toBe("opt-out");
		expect(sorted("Unsubscribe")).toBe("opt-out");
	});

	it("does not make an opt-out of a subject that only holds such a word", () => {
		expect(sorted("Re: One stop shop", "Sounds good.")).toBe("other");
	});
});

describe("a no in the words of a person", () => {
	const sorted = (text: string, autoSubmitted: string | null = null) =>
		classifyReply({
			autoSubmitted,
			fromLocal: "founder",
			subject: "Re: Example on Update Night",
			text,
		});

	it("is an opt-out with either apostrophe", () => {
		for (const text of [
			"Please don't contact me again.",
			"Please don’t contact me again.",
			"Do not email us.",
		]) {
			expect(sorted(text)).toBe("opt-out");
		}
	});

	it("is an opt-out when it also mentions a leave or a vacation", () => {
		expect(
			sorted("Not interested, please remove me. I am on parental leave.")
		).toBe("opt-out");
		expect(sorted("No thanks, enjoy your vacation.")).toBe("opt-out");
	});

	it("leaves an automatic answer out of office", () => {
		expect(sorted("I am on annual leave until Monday.")).toBe("out-of-office");
		expect(sorted("I am away. Please do not email me.", "auto-replied")).toBe(
			"out-of-office"
		);
	});
});
