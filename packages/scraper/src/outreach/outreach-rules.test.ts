import { describe, expect, it } from "bun:test";
import { hashEmail, maskEmail } from "./address.ts";
import {
	capBlock,
	dailyCap,
	nextRampStep,
	planDay,
	type SendCounts,
	segmentDayLimit,
} from "./caps.ts";
import { applyFeedback } from "./feedback.ts";
import { ingestReceived } from "./inbound.ts";
import { FIXED_NOW, newTarget } from "./memory-fixtures.ts";
import { createMemoryOutreachStore } from "./memory-store.ts";
import { suppressAddress } from "./suppression.ts";

const PROSPECT = "founder@example-labs.dev";

function counts(overrides: Partial<SendCounts> = {}): SendCounts {
	return {
		last24h: 0,
		last30d: 0,
		today: 0,
		todayBySegment: {},
		year: 0,
		...overrides,
	};
}

function rawMail(from: string, subject: string, text: string): Uint8Array {
	return new TextEncoder().encode(
		[
			`From: Founder <${from}>`,
			"To: jiawei@hello.updatenight.com",
			`Subject: ${subject}`,
			"Message-ID: <reply-1@example-labs.dev>",
			"Content-Type: text/plain; charset=utf-8",
			"",
			text,
			"",
		].join("\r\n")
	);
}

describe("outreach caps", () => {
	it("ramps 20, 25, 30, then holds at 40 a weekday", () => {
		expect([0, 1, 2, 3, 4, 9].map(dailyCap)).toEqual([20, 25, 30, 40, 40, 40]);
	});

	it("stops at the day's cap and at each hard ceiling", () => {
		expect(capBlock(counts({ today: 19 }), 0)).toBeNull();
		expect(capBlock(counts({ today: 20 }), 0)).toBe("daily-cap");
		expect(capBlock(counts({ last24h: 90 }), 3)).toBe("ceiling-24h");
		expect(capBlock(counts({ last30d: 900 }), 3)).toBe("ceiling-30d");
		expect(capBlock(counts({ year: 9500 }), 3)).toBe("ceiling-year");
	});

	it("keeps every ceiling under the Spam Control Act's bulk line", () => {
		const day = counts({ last24h: 100 });
		expect(capBlock(day, 3)).not.toBeNull();
		expect(capBlock(counts({ last30d: 1000 }), 3)).not.toBeNull();
		expect(capBlock(counts({ year: 10_000 }), 3)).not.toBeNull();
	});

	it("gives no segment more than 60% of a day", () => {
		expect(segmentDayLimit(0)).toBe(12);
		const queued = [
			...Array.from({ length: 20 }, () => ({ segment: "P1" as const })),
			...Array.from({ length: 20 }, () => ({ segment: "P2" as const })),
		];
		const plan = planDay(queued, 0);
		expect(plan).toHaveLength(20);
		expect(plan.filter((row) => row.segment === "P1")).toHaveLength(12);
		expect(plan.filter((row) => row.segment === "P2")).toHaveLength(8);
	});

	it("steps up only after 7 clean days", () => {
		const week = { sent: 100, bounced: 0, complaints: 0 };
		const base = { rampStep: 0, rampStepSince: "2026-12-14", week };
		expect(nextRampStep({ ...base, today: "2026-12-18" })).toBe(0);
		expect(nextRampStep({ ...base, today: "2026-12-21" })).toBe(1);
		expect(
			nextRampStep({
				...base,
				today: "2026-12-21",
				week: { ...week, complaints: 1 },
			})
		).toBe(0);
		expect(
			nextRampStep({
				...base,
				today: "2026-12-21",
				week: { ...week, bounced: 2 },
			})
		).toBe(0);
	});
});

describe("suppression and replies", () => {
	it("a no thanks reply suppresses the address and its domain at once", async () => {
		const memory = createMemoryOutreachStore({ now: () => FIXED_NOW });
		const target = await memory.store.insertTarget(newTarget(PROSPECT));
		await memory.store.updateTarget(target.id, { status: "contacted" });

		const result = await ingestReceived(
			{
				now: FIXED_NOW,
				source: { readObject: () => Promise.reject(new Error("unused")) },
				store: memory.store,
			},
			{
				inboundId: "ses-1",
				kind: "inline",
				raw: rawMail(PROSPECT, "Re: Example on Update Night", "No thanks."),
				spam: false,
				virus: false,
			}
		);

		expect(result.status).toBe("stored");
		expect(result.category).toBe("opt-out");
		expect(
			await memory.store.isSuppressed(hashEmail(PROSPECT), "example-labs.dev")
		).toBe(true);
		expect(
			await memory.store.isSuppressed(
				hashEmail("someone-else@example-labs.dev"),
				"example-labs.dev"
			)
		).toBe(true);
		expect(memory.targets[0]?.status).toBe("stopped");
		expect(memory.sharedOptOuts.has(PROSPECT)).toBe(true);
		// The inbox keeps the sender only masked.
		expect(memory.replies[0]?.fromMasked).toBe(maskEmail(PROSPECT));
		expect(JSON.stringify(memory.replies)).not.toContain(PROSPECT);
	});

	it("the same received mail twice is stored once", async () => {
		const memory = createMemoryOutreachStore({ now: () => FIXED_NOW });
		const mail = {
			inboundId: "ses-2",
			kind: "inline" as const,
			raw: rawMail(PROSPECT, "Re: hi", "Sounds good, thanks."),
			spam: false,
			virus: false,
		};
		const deps = {
			now: FIXED_NOW,
			source: { readObject: () => Promise.reject(new Error("unused")) },
			store: memory.store,
		};
		await ingestReceived(deps, mail);
		const again = await ingestReceived(deps, mail);

		expect(again.status).toBe("duplicate");
		expect(memory.replies).toHaveLength(1);
	});

	it("a hard bounce suppresses the address; a complaint pauses sending", async () => {
		const memory = createMemoryOutreachStore({ now: () => FIXED_NOW });
		const target = await memory.store.insertTarget(newTarget(PROSPECT));
		await memory.store.insertMessage({
			domain: target.domain,
			kind: "first",
			providerId: "p-1",
			segment: "P2",
			sentAt: FIXED_NOW,
			sentBy: null,
			status: "sent",
			subject: "Example on Update Night",
			targetId: target.id,
			templateId: "P2-first",
			toHash: target.emailHash,
			toMasked: target.emailMasked,
		});

		await applyFeedback(
			memory.store,
			{
				kind: "bounce",
				permanent: true,
				providerId: "p-1",
				recipients: [PROSPECT],
				source: "usesend",
			},
			FIXED_NOW
		);
		expect(
			await memory.store.isSuppressed(hashEmail(PROSPECT), "other.dev")
		).toBe(true);

		const complaint = await applyFeedback(
			memory.store,
			{
				kind: "complaint",
				permanent: false,
				providerId: "p-1",
				recipients: [PROSPECT],
				source: "ses",
			},
			FIXED_NOW
		);
		const state = await memory.store.getState();
		expect(complaint.paused).not.toBeNull();
		expect(state.paused).toBe(true);
	});

	it("a manual suppression stops the open target", async () => {
		const memory = createMemoryOutreachStore({ now: () => FIXED_NOW });
		await memory.store.insertTarget(newTarget(PROSPECT));

		await suppressAddress(memory.store, {
			by: "admin-1",
			email: PROSPECT,
			reason: "manual",
			withDomain: false,
		});

		expect(memory.targets[0]?.status).toBe("stopped");
		expect(memory.suppressions).toHaveLength(1);
		expect(memory.suppressions[0]?.masked).toBe(maskEmail(PROSPECT));
	});
});
