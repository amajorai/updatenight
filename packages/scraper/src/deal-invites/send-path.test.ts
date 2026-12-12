/**
 * The send path, behind its gate. No test here reaches a network: the
 * useSend provider gets a fake transport that records what it was asked to
 * post, and a test fails when a request is made that must never be made.
 */
import { describe, expect, it } from "bun:test";
import { DEFAULT_DEAL_INVITE_CONFIG, type DealInviteConfig } from "./config.ts";
import {
	DryRunProvider,
	type EmailProviders,
	type FileWriter,
	type OutboundMessage,
} from "./provider.ts";
import {
	ColdProvider,
	type HttpPost,
	type HttpPostInit,
	DEFAULT_USESEND_URL,
	UseSendProvider,
	sendProviders,
} from "./usesend-provider.ts";
import { sendRouted } from "./route.ts";
import { runDealInvites } from "./run.ts";
import {
	CLOSED_SEND_GATE,
	gateAllows,
	readSendGate,
	type SendGate,
} from "./send-gate.ts";
import { TEMPLATE_VERSION } from "./template.ts";
import {
	CAMPAIGN_ID,
	campaign12,
	consentedContact,
	contact,
	fakeLinks,
	MemoryStore,
} from "./test-fixtures.ts";

const NOW = new Date("2026-11-29T08:30:00.000Z");
const API_KEY = "us_test_key_never_real_0123456789";

const OPEN_ENV = {
	DEALS_EMAIL_ENABLED: "true",
	DEALS_EMAIL_TEMPLATE_APPROVED: TEMPLATE_VERSION,
};
const OPEN_GATE = readSendGate(OPEN_ENV);

const COLD_ON: DealInviteConfig = {
	...DEFAULT_DEAL_INVITE_CONFIG,
	coldPathEnabled: true,
};

class MemoryFiles implements FileWriter {
	files = new Map<string, string>();

	mkdir() {
		return Promise.resolve();
	}

	writeFile(path: string, content: string) {
		this.files.set(path, content);
		return Promise.resolve();
	}
}

interface PostedRequest {
	body: {
		from: string;
		headers: Record<string, string>;
		html: string;
		subject: string;
		text: string;
		to: string[];
	};
	headers: Record<string, string>;
	url: string;
}

/** A transport that records every request and answers like useSend. */
function fakeTransport(answer?: {
	ok: boolean;
	status: number;
	json?: unknown;
}) {
	const requests: PostedRequest[] = [];
	const post: HttpPost = (url: string, init: HttpPostInit) => {
		requests.push({
			url,
			headers: init.headers,
			body: JSON.parse(init.body),
		});
		return Promise.resolve({
			ok: answer?.ok ?? true,
			status: answer?.status ?? 200,
			json: () =>
				Promise.resolve(
					answer?.json ?? { emailId: `us_msg_${requests.length}` }
				),
		});
	};
	return { requests, post };
}

function optInOutbound(extra: Partial<OutboundMessage> = {}): OutboundMessage {
	return {
		outboundEmailId: "row1",
		campaignSlug: "12-12-2026",
		kind: "invite",
		to: "owner@acme.io",
		from: DEFAULT_DEAL_INVITE_CONFIG.fromByRoute.optin,
		route: "optin",
		consent: { at: "2026-11-01T00:00:00.000Z", source: "deal_submitted" },
		subject: "<ADV> List your 12.12 deal on Update Night (Singapore)",
		headers: {
			"List-Unsubscribe":
				"<https://api.updatenight.com/api/deals/unsubscribe?token=t>",
			"List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
		},
		text: "text",
		html: "<p>html</p>",
		templateVersion: TEMPLATE_VERSION,
		...extra,
	};
}

function liveProviders(
	gate: () => SendGate = () => OPEN_GATE,
	answer?: Parameters<typeof fakeTransport>[0]
) {
	const transport = fakeTransport(answer);
	const files = new MemoryFiles();
	const providers: EmailProviders = {
		optin: new UseSendProvider({
			apiKey: API_KEY,
			gate,
			post: transport.post,
		}),
		cold: new ColdProvider("/out", files),
	};
	return { ...transport, files, providers };
}

function storeWith(...contacts: ReturnType<typeof contact>[]) {
	const store = new MemoryStore(NOW);
	store.campaigns.push(campaign12());
	store.contacts.push(...contacts);
	return store;
}

function run(
	store: MemoryStore,
	providers: EmailProviders,
	extra: Partial<Parameters<typeof runDealInvites>[0]> = {}
) {
	return runDealInvites({
		campaignSlug: "12-12-2026",
		kind: "invite",
		now: NOW,
		links: fakeLinks,
		providers,
		store,
		gate: OPEN_GATE,
		...extra,
	});
}

describe("send gate", () => {
	it("is closed unless both switches are set exactly", () => {
		const closed: Record<string, string | undefined>[] = [
			{},
			{ DEALS_EMAIL_ENABLED: "true" },
			{ DEALS_EMAIL_TEMPLATE_APPROVED: TEMPLATE_VERSION },
			{ ...OPEN_ENV, DEALS_EMAIL_ENABLED: undefined },
			{ ...OPEN_ENV, DEALS_EMAIL_ENABLED: "" },
			{ ...OPEN_ENV, DEALS_EMAIL_ENABLED: "false" },
			{ ...OPEN_ENV, DEALS_EMAIL_ENABLED: "1" },
			{ ...OPEN_ENV, DEALS_EMAIL_ENABLED: "yes" },
			{ ...OPEN_ENV, DEALS_EMAIL_ENABLED: "TRUE" },
			{ ...OPEN_ENV, DEALS_EMAIL_ENABLED: " true" },
			{ ...OPEN_ENV, DEALS_EMAIL_TEMPLATE_APPROVED: "" },
			{ ...OPEN_ENV, DEALS_EMAIL_TEMPLATE_APPROVED: "true" },
			{
				...OPEN_ENV,
				DEALS_EMAIL_TEMPLATE_APPROVED: "deal-invite-2026-11-29.1",
			},
			{
				...OPEN_ENV,
				DEALS_EMAIL_TEMPLATE_APPROVED: `${TEMPLATE_VERSION} `,
			},
			{
				...OPEN_ENV,
				DEALS_EMAIL_TEMPLATE_APPROVED: TEMPLATE_VERSION.toUpperCase(),
			},
		];
		for (const env of closed) {
			const gate = readSendGate(env);
			expect(gate.open).toBe(false);
			expect(gate.approvedVersion).toBeNull();
			expect(gate.closedBy.length).toBeGreaterThan(0);
			expect(gateAllows(gate, TEMPLATE_VERSION)).toBe(false);
		}
	});

	it("opens only for the template version of this build", () => {
		expect(OPEN_GATE).toEqual({
			open: true,
			approvedVersion: TEMPLATE_VERSION,
			closedBy: [],
		});
		expect(gateAllows(OPEN_GATE, TEMPLATE_VERSION)).toBe(true);
		// An approval of the old wording does not carry over to a new one.
		expect(gateAllows(OPEN_GATE, "deal-invite-2027-01-01.1")).toBe(false);
		expect(gateAllows(OPEN_GATE, "")).toBe(false);
		const next = readSendGate(OPEN_ENV, "deal-invite-2027-01-01.1");
		expect(next.open).toBe(false);
	});

	it("names what is missing and never a value", () => {
		const gate = readSendGate({ DEALS_EMAIL_TEMPLATE_APPROVED: "something" });
		expect(gate.closedBy).toHaveLength(2);
		expect(gate.closedBy.join(" ")).toContain("DEALS_EMAIL_ENABLED");
		expect(gate.closedBy.join(" ")).not.toContain("something");
	});

	it("treats a missing gate, and one that was tampered with, as closed", () => {
		expect(gateAllows(undefined, TEMPLATE_VERSION)).toBe(false);
		expect(gateAllows(CLOSED_SEND_GATE, TEMPLATE_VERSION)).toBe(false);
		expect(
			gateAllows(
				{ open: true, approvedVersion: TEMPLATE_VERSION, closedBy: ["x"] },
				TEMPLATE_VERSION
			)
		).toBe(false);
		expect(
			gateAllows(
				{ open: true, approvedVersion: null, closedBy: [] },
				TEMPLATE_VERSION
			)
		).toBe(false);
	});
});

describe("UseSendProvider", () => {
	it("posts one opted-in message with the unsubscribe headers and an idempotency key", async () => {
		const { requests, providers } = liveProviders();
		const id = await providers.optin.send(optInOutbound());
		expect(id).toBe("us_msg_1");
		expect(requests).toHaveLength(1);
		const [request] = requests;
		expect(request?.url).toBe(`${DEFAULT_USESEND_URL}/api/v1/emails`);
		expect(request?.headers.Authorization).toBe(`Bearer ${API_KEY}`);
		expect(request?.headers["Idempotency-Key"]).toBe("deal-invite-row1");
		expect(request?.body.to).toEqual(["owner@acme.io"]);
		expect(request?.body.from).toBe(
			DEFAULT_DEAL_INVITE_CONFIG.fromByRoute.optin
		);
		expect(request?.body.subject.startsWith("<ADV> ")).toBe(true);
		expect(request?.body.headers).toEqual({
			"List-Unsubscribe":
				"<https://api.updatenight.com/api/deals/unsubscribe?token=t>",
			"List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
		});
	});

	it("posts to the useSend address from USESEND_URL, never to Resend", async () => {
		const transport = fakeTransport();
		const provider = new UseSendProvider({
			apiKey: API_KEY,
			gate: () => OPEN_GATE,
			post: transport.post,
			url: "https://send.test.local/",
		});
		expect(provider.name).toBe("usesend");
		await provider.send(optInOutbound());
		expect(transport.requests.map((r) => r.url)).toEqual([
			"https://send.test.local/api/v1/emails",
		]);
		expect(transport.requests[0]?.url).not.toContain("resend");
	});

	it("makes no request while either switch is off", async () => {
		const gates: SendGate[] = [
			CLOSED_SEND_GATE,
			readSendGate({}),
			readSendGate({ DEALS_EMAIL_ENABLED: "true" }),
			readSendGate({ DEALS_EMAIL_TEMPLATE_APPROVED: TEMPLATE_VERSION }),
		];
		for (const gate of gates) {
			const { requests, providers } = liveProviders(() => gate);
			await expect(providers.optin.send(optInOutbound())).rejects.toThrow(
				"send gate is closed"
			);
			expect(requests).toHaveLength(0);
		}
	});

	it("reads the gate again before every send, so a switch stops a run", async () => {
		let gate = OPEN_GATE;
		const { requests, providers } = liveProviders(() => gate);
		await providers.optin.send(optInOutbound());
		gate = readSendGate({ ...OPEN_ENV, DEALS_EMAIL_ENABLED: "false" });
		await expect(
			providers.optin.send(optInOutbound({ outboundEmailId: "row2" }))
		).rejects.toThrow("send gate is closed");
		expect(requests).toHaveLength(1);
	});

	it("makes no request for a template version that was not approved", async () => {
		const { requests, providers } = liveProviders();
		await expect(
			providers.optin.send(
				optInOutbound({ templateVersion: "deal-invite-2027-01-01.1" })
			)
		).rejects.toThrow("send gate is closed");
		expect(requests).toHaveLength(0);
	});

	it("makes no request for a message without a stored opt-in", async () => {
		const withoutConsent: Partial<OutboundMessage>[] = [
			{ consent: undefined },
			{ consent: { at: "not a date", source: "deal_submitted" } },
			{
				consent: {
					at: "2026-11-01T00:00:00.000Z",
					source: "scraped" as never,
				},
			},
			{ consent: { at: "", source: "invite_checkbox" } },
		];
		for (const extra of withoutConsent) {
			const { requests, providers } = liveProviders();
			await expect(
				providers.optin.send(optInOutbound(extra))
			).rejects.toThrow("scraped contact never goes through useSend");
			expect(requests).toHaveLength(0);
		}
	});

	it("makes no request for a cold message, a missing <ADV> label or missing unsubscribe headers", async () => {
		const bad: [Partial<OutboundMessage>, string][] = [
			[{ route: "cold" }, "only takes the optin route"],
			[{ subject: "List your deal" }, "<ADV>"],
			[{ subject: "<adv> List your deal" }, "<ADV>"],
			[{ headers: {} }, "List-Unsubscribe"],
			[
				{
					headers: {
						"List-Unsubscribe": "<https://api.updatenight.com/u?token=t>",
					},
				},
				"List-Unsubscribe-Post",
			],
			[
				{
					headers: {
						"List-Unsubscribe": "<http://api.updatenight.com/u?token=t>",
						"List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
					},
				},
				"https",
			],
			[{ to: "a@acme.io, b@other.io" }, "one plain address"],
			[{ from: " " }, "no sender"],
		];
		for (const [extra, reason] of bad) {
			const { requests, providers } = liveProviders();
			await expect(
				providers.optin.send(optInOutbound(extra))
			).rejects.toThrow(reason);
			expect(requests).toHaveLength(0);
		}
	});

	it("reports a failure without the key or the address", async () => {
		const refused = liveProviders(undefined, { ok: false, status: 422 });
		const error = await refused.providers.optin
			.send(optInOutbound())
			.catch((caught: unknown) => caught as Error);
		expect(error).toBeInstanceOf(Error);
		expect((error as Error).message).toBe("useSend answered 422");

		const noId = liveProviders(undefined, { ok: true, status: 200, json: {} });
		await expect(noId.providers.optin.send(optInOutbound())).rejects.toThrow(
			"no message id"
		);

		const failing = new UseSendProvider({
			apiKey: API_KEY,
			gate: () => OPEN_GATE,
			post: () => Promise.reject(new Error(`boom ${API_KEY} owner@acme.io`)),
		});
		const unreachable = await failing
			.send(optInOutbound())
			.catch((caught: unknown) => caught as Error);
		expect((unreachable as Error).message).toBe("useSend could not be reached");
		expect((unreachable as Error).message).not.toContain(API_KEY);
	});

	it("is not built without a key, and sendProviders not while the gate is closed", () => {
		expect(
			() => new UseSendProvider({ apiKey: "  ", gate: () => OPEN_GATE })
		).toThrow("USESEND_API_KEY is not set");
		expect(() =>
			sendProviders({
				apiKey: API_KEY,
				dir: "/out",
				gate: () => readSendGate({ DEALS_EMAIL_ENABLED: "true" }),
			})
		).toThrow("send gate is closed");
		expect(() =>
			sendProviders({ apiKey: undefined, dir: "/out", gate: () => OPEN_GATE })
		).toThrow("USESEND_API_KEY is not set");
		const providers = sendProviders({
			apiKey: API_KEY,
			dir: "/out",
			gate: () => OPEN_GATE,
			post: fakeTransport().post,
		});
		expect(providers.optin.dryRun).toBe(false);
		expect(providers.optin.route).toBe("optin");
		// The cold route has no provider that delivers.
		expect(providers.cold.dryRun).toBe(true);
		expect(providers.cold.route).toBe("cold");
		expect(providers.cold).toBeInstanceOf(DryRunProvider);
	});
});

describe("a scraped contact never reaches useSend", () => {
	const scraped = () =>
		contact("scraped-shop.io", {
			emailSource: "https://scraped-shop.io/contact",
		});

	it("is skipped by a send run while the cold path is off: no request, no row", async () => {
		const store = storeWith(scraped());
		const { requests, files, providers } = liveProviders();
		const result = await run(store, providers);
		expect(requests).toHaveLength(0);
		expect(files.files.size).toBe(0);
		expect(store.emails).toHaveLength(0);
		expect(result.sent).toBe(0);
		expect(result.skipped["no consent, cold path off"]).toBe(1);
	});

	it("goes to the cold dry run, never to useSend, when the cold path is on", async () => {
		const store = storeWith(scraped(), consentedContact("owner-shop.io"));
		const { requests, files, providers } = liveProviders();
		const result = await run(store, providers, { config: COLD_ON });
		// Only the opted-in owner was posted to useSend.
		expect(requests).toHaveLength(1);
		expect(requests[0]?.body.to).toEqual(["hello@owner-shop.io"]);
		for (const request of requests) {
			expect(request.body.to).not.toContain("hello@scraped-shop.io");
		}
		expect(result.sent).toBe(1);
		expect(result.plannedByRoute).toEqual({ optin: 1, cold: 1 });
		const coldRow = store.emails.find((e) => e.to === "hello@scraped-shop.io");
		expect(coldRow?.status).toBe("dry-run");
		expect(coldRow?.provider).toBe("dry-run-cold");
		expect([...files.files.keys()].join()).toContain("cold-");
	});

	it("is refused at the send boundary when a caller puts useSend in the cold slot", async () => {
		const { requests, providers } = liveProviders();
		const swapped: EmailProviders = {
			optin: providers.optin,
			cold: providers.optin,
		};
		const target = scraped();
		await expect(
			sendRouted(
				swapped,
				target,
				{
					outboundEmailId: "row1",
					campaignSlug: "12-12-2026",
					kind: "invite",
					to: target.email,
					subject: "<ADV> List your 12.12 deal on Update Night (Singapore)",
					headers: optInOutbound().headers,
					text: "t",
					html: "h",
					templateVersion: TEMPLATE_VERSION,
				},
				COLD_ON
			)
		).rejects.toThrow("serves the optin route, not cold");
		expect(requests).toHaveLength(0);
	});

	it("is refused by the provider itself when the boundary is bypassed", async () => {
		const { requests, providers } = liveProviders();
		const target = scraped();
		// A caller that skips sendRouted and claims the optin route.
		await expect(
			providers.optin.send(
				optInOutbound({ to: target.email, consent: undefined })
			)
		).rejects.toThrow("scraped contact never goes through useSend");
		expect(requests).toHaveLength(0);
	});

	it("does not pass with a consent the caller wrote on the message", async () => {
		const { requests, providers } = liveProviders();
		const target = scraped();
		const forged = {
			...optInOutbound({ to: target.email }),
			route: "optin",
		} as never;
		// sendRouted takes the opt-in from the stored contact only.
		await expect(
			sendRouted(providers, target, forged, COLD_ON)
		).resolves.toMatchObject({ route: "cold", provider: "dry-run-cold" });
		expect(requests).toHaveLength(0);
	});

	it("is refused when it has a consent time but no known source, or the reverse", async () => {
		const half = [
			contact("half-a.io", { consentAt: new Date("2026-11-01T00:00:00Z") }),
			contact("half-b.io", { consentSource: "deal_submitted" }),
			contact("half-c.io", {
				consentAt: new Date("2026-11-01T00:00:00Z"),
				consentSource: "scraped" as never,
			}),
			contact("half-d.io", {
				consentAt: new Date(Number.NaN),
				consentSource: "deal_submitted",
			}),
		];
		const store = storeWith(...half);
		const { requests, providers } = liveProviders();
		const result = await run(store, providers, { config: COLD_ON });
		expect(requests).toHaveLength(0);
		expect(result.sent).toBe(0);
		expect(result.plannedByRoute.optin).toBe(0);
	});
});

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
		expect(row?.provider).toBe("optin");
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
