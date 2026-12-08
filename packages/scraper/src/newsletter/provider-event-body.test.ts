// Reading a useSend webhook body (provider-event-body.ts).
import { describe, expect, it } from "bun:test";
import { type ProviderEvent, providerEventOf } from "./provider-event-body.ts";

const NOW = new Date("2026-12-05T12:00:00.000Z");

/** A useSend webhook body, as its webhook-service.ts builds one. */
function event(
	type: string,
	emailId: string,
	extra: Record<string, unknown> = {}
) {
	return JSON.stringify({
		id: "call_1",
		type,
		version: "2026-01-18",
		createdAt: NOW.toISOString(),
		teamId: 1,
		attempt: 1,
		data: {
			id: emailId,
			status: "DELIVERED",
			from: "digest@updatenight.com",
			to: ["someone@example.com"],
			occurredAt: NOW.toISOString(),
			...extra,
		},
	});
}

const read = (
	kind: ProviderEvent["kind"],
	extra: Partial<ProviderEvent> = {}
): ProviderEvent => ({
	eventId: "call_1",
	kind,
	providerId: "e1",
	hard: true,
	readerStatus: null,
	...extra,
});

describe("provider event bodies", () => {
	it("reads the events this list acts on, and nothing else", () => {
		expect(providerEventOf(event("email.delivered", "e1"))).toEqual(
			read("delivered")
		);
		expect(
			providerEventOf(
				event("email.bounced", "e1", {
					bounce: { type: "Permanent", subType: "General" },
				})
			)
		).toEqual(read("bounced"));
		for (const type of ["Transient", "Undetermined"]) {
			expect(
				providerEventOf(event("email.bounced", "e1", { bounce: { type } }))
			).toEqual(read("bounced", { hard: false, readerStatus: null }));
		}
		expect(providerEventOf(event("email.complained", "e1"))).toEqual(
			read("complained")
		);
		expect(
			providerEventOf(event("email.failed", "e1", { failed: { reason: "x" } }))
		).toEqual(read("failed"));
		expect(providerEventOf(event("email.rejected", "e1"))).toEqual(
			read("failed")
		);
		expect(
			providerEventOf(
				event("email.suppressed", "e1", {
					suppression: { type: "Bounce", reason: "x" },
				})
			)
		).toEqual(read("failed", { readerStatus: "bounced" }));
		expect(
			providerEventOf(
				event("email.suppressed", "e1", {
					suppression: { type: "Complaint", reason: "x" },
				})
			)
		).toEqual(read("failed", { readerStatus: "complained" }));
		expect(
			providerEventOf(
				event("email.suppressed", "e1", {
					suppression: { type: "Manual", reason: "x" },
				})
			)
		).toEqual(read("failed"));
		// The issue counts its own opens and clicks; the provider's would
		// count each one twice.
		expect(providerEventOf(event("email.opened", "e1"))).toBeNull();
		expect(providerEventOf(event("email.clicked", "e1"))).toBeNull();
		expect(providerEventOf(event("webhook.test", "e1"))).toBeNull();
		expect(providerEventOf(event("constructor", "e1"))).toBeNull();
		expect(providerEventOf("not json")).toBeNull();
		expect(
			providerEventOf(JSON.stringify({ type: "email.bounced", data: {} }))
		).toBeNull();
		expect(providerEventOf(event("email.bounced", "x".repeat(201)))).toBeNull();
		// No event id: still applied, without the dedupe.
		const { id: _id, ...noId } = JSON.parse(event("email.delivered", "e1"));
		expect(providerEventOf(JSON.stringify(noId))).toEqual(
			read("delivered", { eventId: null })
		);
	});
});
