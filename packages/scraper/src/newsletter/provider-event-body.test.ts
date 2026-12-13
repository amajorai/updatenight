// Reading a Resend webhook body (provider-event-body.ts).
import { describe, expect, it } from "bun:test";
import { type ProviderEvent, providerEventOf } from "./provider-event-body.ts";

const NOW = new Date("2026-12-05T12:00:00.000Z");
const CALL_ID = "msg_2b3c";

/** A Resend webhook body, in the shape of resend.com/docs/webhooks/emails. */
function event(
	type: string,
	emailId: string,
	extra: Record<string, unknown> = {}
) {
	return JSON.stringify({
		type,
		created_at: NOW.toISOString(),
		data: {
			email_id: emailId,
			created_at: NOW.toISOString(),
			from: "Update Night <hello@updatenight.com>",
			to: ["Reader@Example.com"],
			subject: "This week",
			...extra,
		},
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

const of = (body: string) => providerEventOf(body, CALL_ID);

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
		for (const type of ["Temporary", "Transient", "Undetermined"]) {
			expect(of(event("email.bounced", "e1", { bounce: { type } }))).toEqual(
				read("bounced", { hard: false })
			);
		}
		expect(of(event("email.complained", "e1"))).toEqual(read("complained"));
		expect(
			of(event("email.failed", "e1", { failed: { reason: "quota" } }))
		).toEqual(read("failed"));
		expect(
			of(
				event("email.suppressed", "e1", {
					suppressed: { type: "OnAccountSuppressionList", message: "x" },
				})
			)
		).toEqual(read("failed", { readerStatus: "bounced" }));
	});

	it("ignores every other body", () => {
		// The issue counts its own opens and clicks; the provider's would
		// count each one twice.
		expect(of(event("email.opened", "e1"))).toBeNull();
		expect(of(event("email.clicked", "e1"))).toBeNull();
		expect(of(event("email.sent", "e1"))).toBeNull();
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
		expect(providerEventOf(event("email.delivered", "e1"))).toEqual(
			read("delivered", { eventId: null })
		);
		expect(providerEventOf(event("email.delivered", "e1"), " ")).toEqual(
			read("delivered", { eventId: null })
		);
		expect(
			providerEventOf(event("email.delivered", "e1"), "m".repeat(257))
		).toEqual(read("delivered", { eventId: null }));
	});
});
