// Reading a useSend webhook body (provider-event-body.ts).
import { describe, expect, it } from "bun:test";
import { type ProviderEvent, providerEventOf } from "./provider-event-body.ts";

const NOW = new Date("2026-12-05T12:00:00.000Z");
const CALL_ID = "call_2b3c";

/** A useSend webhook body, in the shape of docs.usesend.com guides/webhooks. */
function event(
	type: string,
	emailId: string,
	extra: Record<string, unknown> = {},
	callId: unknown = CALL_ID
) {
	return JSON.stringify({
		id: callId,
		type,
		version: "2026-01-18",
		createdAt: NOW.toISOString(),
		teamId: 1,
		data: {
			id: emailId,
			status: "DELIVERED",
			from: "Update Night <hello@updatenight.com>",
			to: ["Reader@Example.com"],
			subject: "This week",
			occurredAt: NOW.toISOString(),
			...extra,
		},
		attempt: 1,
	});
}

const read = (
	kind: ProviderEvent["kind"],
	extra: Partial<ProviderEvent> = {}
): ProviderEvent => ({
	eventId: CALL_ID,
	kind,
	providerId: "e1",
	hard: true,
	readerStatus: null,
	recipients: ["reader@example.com"],
	...extra,
});

const of = (body: string) => providerEventOf(body);

describe("provider event bodies", () => {
	it("reads the events this list acts on", () => {
		expect(of(event("email.delivered", "e1"))).toEqual(read("delivered"));
		expect(
			of(
				event("email.bounced", "e1", {
					bounce: { type: "Permanent", subType: "Suppressed", message: "x" },
				})
			)
		).toEqual(read("bounced"));
		for (const type of ["Transient", "Undetermined"]) {
			expect(of(event("email.bounced", "e1", { bounce: { type } }))).toEqual(
				read("bounced", { hard: false })
			);
		}
		expect(of(event("email.complained", "e1"))).toEqual(read("complained"));
		expect(
			of(event("email.failed", "e1", { failed: { reason: "quota" } }))
		).toEqual(read("failed"));
		expect(of(event("email.rejected", "e1", { status: "REJECTED" }))).toEqual(
			read("failed")
		);
		for (const type of ["Bounce", "Manual", undefined]) {
			expect(
				of(
					event("email.suppressed", "e1", {
						suppression: { type, reason: "x" },
					})
				)
			).toEqual(read("failed", { readerStatus: "bounced" }));
		}
		expect(
			of(
				event("email.suppressed", "e1", {
					suppression: { type: "Complaint", reason: "x" },
				})
			)
		).toEqual(read("failed", { readerStatus: "complained" }));
	});

	it("ignores every other body", () => {
		// The issue counts its own opens and clicks; the provider's would
		// count each one twice.
		expect(of(event("email.opened", "e1"))).toBeNull();
		expect(of(event("email.clicked", "e1"))).toBeNull();
		expect(of(event("email.sent", "e1"))).toBeNull();
		expect(of(event("email.queued", "e1"))).toBeNull();
		expect(
			of(
				JSON.stringify({
					id: CALL_ID,
					type: "webhook.test",
					data: { test: true },
				})
			)
		).toBeNull();
		expect(of(event("constructor", "e1"))).toBeNull();
		expect(of("not json")).toBeNull();
		expect(of(JSON.stringify({ type: "email.bounced", data: {} }))).toBeNull();
		expect(of(event("email.bounced", "x".repeat(201)))).toBeNull();
	});

	it("reads the recipients as valid normalised addresses, whatever their shape", () => {
		const recipients = (to: unknown) =>
			of(event("email.bounced", "e1", { to }))?.recipients;
		expect(recipients(" One@Example.com ")).toEqual(["one@example.com"]);
		expect(
			recipients(["a@example.com", "A@example.com", "not an address", 7])
		).toEqual(["a@example.com"]);
		expect(recipients({ address: "a@example.com" })).toEqual([]);
		expect(recipients(undefined)).toEqual([]);
		// An odd recipient list never costs the event its email id.
		expect(of(event("email.bounced", "e1", { to: 42 }))?.providerId).toBe("e1");
	});

	it("keeps the call id only when there is a usable one", () => {
		for (const callId of [null, " ", "m".repeat(257), 42]) {
			expect(of(event("email.delivered", "e1", {}, callId))).toEqual(
				read("delivered", { eventId: null })
			);
		}
	});
});
