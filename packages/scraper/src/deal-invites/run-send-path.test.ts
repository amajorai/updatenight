/**
 * A whole run with the send path. No test here reaches a network: the
 * useSend provider gets a fake transport that records what it was asked to
 * post, and a test fails when a request is made that must never be made.
 */
import { describe, expect, it } from "bun:test";
import { DryRunProvider, type EmailProviders } from "./provider.ts";
import { CLOSED_SEND_GATE, readSendGate, type SendGate } from "./send-gate.ts";
import {
	API_KEY,
	COLD_ON,
	fakeTransport,
	liveProviders,
	MemoryFiles,
	NOW,
	OPEN_ENV,
	OPEN_GATE,
	run,
	storeWith,
} from "./send-path.fixtures.ts";
import { TEMPLATE_VERSION } from "./template.ts";
import { CAMPAIGN_ID, consentedContact, contact } from "./test-fixtures.ts";
import {
	ColdProvider,
	type HttpPost,
	UseSendProvider,
} from "./usesend-provider.ts";

/** Lets the next writes to an email row fail, and records the waits. */
function breakWrites(store: ReturnType<typeof storeWith>) {
	const write = store.updateEmail.bind(store);
	const waits: number[] = [];
	let failures = 0;
	store.updateEmail = (id, patch) => {
		if (failures > 0) {
			failures -= 1;
			return Promise.reject(new Error("database away"));
		}
		return write(id, patch);
	};
	return {
		fail(times: number) {
			failures = times;
		},
		pause(ms: number) {
			waits.push(ms);
			return Promise.resolve();
		},
		waits,
	};
}

describe("runDealInvites with the send path", () => {
	it("refuses a provider that delivers when no gate or a closed gate is given", async () => {
		const closed: (SendGate | undefined)[] = [
			undefined,
			CLOSED_SEND_GATE,
			readSendGate({ DEALS_EMAIL_ENABLED: "true" }),
			readSendGate({ DEALS_EMAIL_TEMPLATE_APPROVED: TEMPLATE_VERSION }),
			readSendGate(OPEN_ENV, "deal-invite-2027-01-01.1"),
		];
		for (const gate of closed) {
			const store = storeWith(consentedContact("owner.io"));
			const { requests, providers } = liveProviders();
			await expect(run(store, providers, { gate })).rejects.toThrow(
				"no send path"
			);
			expect(requests).toHaveLength(0);
			expect(store.emails).toHaveLength(0);
		}
	});

	it("never lets the cold route deliver, even with the gate open", async () => {
		const store = storeWith(contact("scraped.io"));
		const { requests, providers } = liveProviders();
		let delivered = 0;
		const realCold: EmailProviders = {
			optin: providers.optin,
			cold: {
				dryRun: false,
				name: "cold-real",
				route: "cold",
				send: () => {
					delivered++;
					return Promise.resolve("id");
				},
			},
		};
		await expect(run(store, realCold, { config: COLD_ON })).rejects.toThrow(
			"no send path for the cold route"
		);
		expect(delivered).toBe(0);
		expect(requests).toHaveLength(0);
		expect(store.emails).toHaveLength(0);
	});

	it("delivers to an opted-in contact: row sent, provider id stored, contact marked", async () => {
		const owner = consentedContact("owner.io");
		const store = storeWith(owner);
		const { requests, providers } = liveProviders();
		const result = await run(store, providers);
		expect(requests).toHaveLength(1);
		expect(result.sent).toBe(1);
		expect(result.failed).toBe(0);
		expect(store.emails).toHaveLength(1);
		const [row] = store.emails;
		expect(row?.status).toBe("sent");
		expect(row?.provider).toBe("usesend");
		expect(row?.providerId).toBe("us_msg_1");
		expect(row?.sentAt).toEqual(NOW);
		expect(row?.templateVersion).toBe(TEMPLATE_VERSION);
		const stored = store.contacts.find((c) => c._id === owner._id);
		expect(stored?.lastInvitedAt).toEqual(NOW);
		expect(stored?.invitedCampaignIds).toEqual([CAMPAIGN_ID]);
		// The message carries the opt-in read from the stored contact.
		expect(requests[0]?.body.subject.startsWith("<ADV> ")).toBe(true);
		expect(requests[0]?.body.headers["List-Unsubscribe-Post"]).toBe(
			"List-Unsubscribe=One-Click"
		);
	});

	it("does not mail a contact twice: a second run finds it invited", async () => {
		const store = storeWith(consentedContact("owner.io"));
		const { requests, providers } = liveProviders();
		await run(store, providers);
		const second = await run(store, providers);
		expect(requests).toHaveLength(1);
		expect(second.sent).toBe(0);
		expect(second.skipped["already invited"]).toBe(1);
	});

	it("does not mail a contact that unsubscribed after the selection", async () => {
		const first = consentedContact("first.io");
		const second = consentedContact("second.io");
		const store = storeWith(first, second);
		const transport = fakeTransport();
		// The unsubscribe of the second contact arrives while the first is sent.
		const post: HttpPost = (url, init) => {
			const stored = store.contacts.find((c) => c._id === second._id);
			if (stored) {
				stored.optedOut = true;
			}
			return transport.post(url, init);
		};
		const providers: EmailProviders = {
			optin: new UseSendProvider({
				apiKey: API_KEY,
				gate: () => OPEN_GATE,
				post,
			}),
			cold: new ColdProvider("/out", new MemoryFiles()),
		};
		const result = await run(store, providers);
		expect(transport.requests).toHaveLength(1);
		expect(transport.requests[0]?.body.to).toEqual(["hello@first.io"]);
		expect(result.sent).toBe(1);
		expect(result.withdrawn).toBe(1);
		expect(store.emails).toHaveLength(1);
	});

	it("never mails an opted out, bounced or complained contact, whatever its consent", async () => {
		const store = storeWith(
			consentedContact("out.io", { optedOut: true }),
			consentedContact("bounced.io", { bounced: true }),
			consentedContact("complained.io", { complained: true })
		);
		const { requests, providers } = liveProviders();
		const result = await run(store, providers, { config: COLD_ON });
		expect(requests).toHaveLength(0);
		expect(result.sent).toBe(0);
		expect(store.emails).toHaveLength(0);
	});

	it("stops the run when a switch is turned off midway: the rest fails, nothing more is posted", async () => {
		const store = storeWith(
			consentedContact("a.io"),
			consentedContact("b.io"),
			consentedContact("c.io")
		);
		let gate = OPEN_GATE;
		const transport = fakeTransport();
		const post: HttpPost = (url, init) => {
			gate = readSendGate({ ...OPEN_ENV, DEALS_EMAIL_ENABLED: "false" });
			return transport.post(url, init);
		};
		const providers: EmailProviders = {
			optin: new UseSendProvider({ apiKey: API_KEY, gate: () => gate, post }),
			cold: new ColdProvider("/out", new MemoryFiles()),
		};
		const result = await run(store, providers);
		expect(transport.requests).toHaveLength(1);
		expect(result.sent).toBe(1);
		expect(result.failed).toBe(2);
		expect(store.emails.map((e) => e.status)).toEqual([
			"sent",
			"failed",
			"failed",
		]);
	});

	it("marks a refused delivery as failed and does not mark the contact invited", async () => {
		const owner = consentedContact("owner.io");
		const store = storeWith(owner);
		const { providers } = liveProviders(undefined, { ok: false, status: 500 });
		const result = await run(store, providers);
		expect(result.sent).toBe(0);
		expect(result.failed).toBe(1);
		expect(store.emails[0]?.status).toBe("failed");
		expect(store.emails[0]?.error).toBe("useSend answered 500");
		const stored = store.contacts.find((c) => c._id === owner._id);
		expect(stored?.lastInvitedAt).toBeUndefined();
		expect(stored?.invitedCampaignIds).toEqual([]);
	});

	it("never mails a contact again when useSend took the email and did not answer", async () => {
		const store = storeWith(consentedContact("a.io"), consentedContact("b.io"));
		const lost: EmailProviders = {
			optin: new UseSendProvider({
				apiKey: API_KEY,
				gate: () => OPEN_GATE,
				post: () => Promise.reject(new Error("timeout")),
			}),
			cold: new ColdProvider("/out", new MemoryFiles()),
		};
		const first = await run(store, lost);
		// The run ends there: the second contact is left for the next one.
		expect(first).toMatchObject({ failed: 0, sent: 0, unanswered: 1 });
		expect(store.emails).toHaveLength(1);
		expect(store.emails[0]).toMatchObject({
			error: "useSend could not be reached",
			status: "queued",
		});

		const { requests, providers } = liveProviders();
		const second = await run(store, providers);
		expect(second.skipped["already invited"]).toBe(1);
		expect(requests.map((request) => request.body.to)).toEqual([
			["hello@b.io"],
		]);
	});

	it("writes a taken email down after the database failed for a moment", async () => {
		const store = storeWith(consentedContact("a.io"));
		const { fail, waits, pause } = breakWrites(store);
		fail(2);
		const { requests, providers } = liveProviders();
		const result = await run(store, providers, { pause });
		expect(result).toMatchObject({ failed: 0, sent: 1 });
		expect(requests).toHaveLength(1);
		expect(waits).toHaveLength(2);
		expect(store.emails[0]).toMatchObject({
			providerId: "us_msg_1",
			status: "sent",
		});
		expect(store.contacts[0]?.invitedCampaignIds).toEqual([CAMPAIGN_ID]);
	});

	it("never mails a contact again when the database stays away after the send", async () => {
		const store = storeWith(consentedContact("a.io"));
		const { fail, pause } = breakWrites(store);
		fail(Number.POSITIVE_INFINITY);
		const { requests, providers } = liveProviders();
		await expect(run(store, providers, { pause })).rejects.toThrow("us_msg_1");
		expect(store.emails[0]?.status).toBe("queued");

		fail(0);
		const second = await run(store, providers);
		expect(second.skipped["already invited"]).toBe(1);
		expect(requests).toHaveLength(1);
	});

	it("keeps the daily cap and the bounce stop on the send path", async () => {
		const many = Array.from({ length: 60 }, (_, i) =>
			consentedContact(`cap${String(i).padStart(2, "0")}.io`)
		);
		const store = storeWith(...many);
		const { requests, providers } = liveProviders();
		const result = await run(store, providers);
		expect(result.dailyCap).toBe(50);
		expect(requests).toHaveLength(50);
		expect(result.capped).toBe(10);
		// A second run on the same day finds the cap used up.
		const again = await run(store, providers);
		expect(again.sent).toBe(0);
		expect(requests).toHaveLength(50);

		// 3 bounces of 50 sent is 6%, above the 5% stop.
		for (const row of store.emails.slice(0, 3)) {
			row.status = "bounced";
		}
		const nextDay = new Date(NOW.getTime() + 24 * 60 * 60 * 1000);
		store.clock = nextDay;
		const stopped = await run(store, providers, { now: nextDay });
		expect(stopped.stopped).toContain("bounce rate 6%");
		expect(requests).toHaveLength(50);
	});

	it("is a plain dry run with dry-run providers even when the gate is open", async () => {
		const store = storeWith(consentedContact("owner.io"));
		const files = new MemoryFiles();
		const providers: EmailProviders = {
			optin: new DryRunProvider("/out", "optin", files),
			cold: new ColdProvider("/out", files),
		};
		const result = await run(store, providers);
		expect(result.sent).toBe(0);
		expect(result.planned).toBe(1);
		expect(store.emails[0]?.status).toBe("dry-run");
		expect(store.contacts[0]?.lastInvitedAt).toBeUndefined();
	});
});
