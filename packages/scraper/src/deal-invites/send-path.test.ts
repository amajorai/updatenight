/**
 * The send path, behind its gate. No test here reaches a network: the
 * useSend provider gets a fake transport that records what it was asked to
 * post, and a test fails when a request is made that must never be made.
 */
import { describe, expect, it } from "bun:test";
import { DEFAULT_DEAL_INVITE_CONFIG } from "./config.ts";
import {
	DryRunProvider,
	type EmailProviders,
	NoAnswerError,
	type OutboundMessage,
} from "./provider.ts";
import { sendRouted } from "./route.ts";
import { CLOSED_SEND_GATE, readSendGate, type SendGate } from "./send-gate.ts";
import {
	API_KEY,
	COLD_ON,
	fakeTransport,
	liveProviders,
	OPEN_ENV,
	OPEN_GATE,
	optInOutbound,
	run,
	storeWith,
} from "./send-path.fixtures.ts";
import { TEMPLATE_VERSION } from "./template.ts";
import { consentedContact, contact } from "./test-fixtures.ts";
import {
	DEFAULT_USESEND_URL,
	sendProviders,
	UseSendProvider,
} from "./usesend-provider.ts";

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

	it("posts to the useSend address from OUTREACH_USESEND_URL, never to Resend", async () => {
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
			await expect(providers.optin.send(optInOutbound(extra))).rejects.toThrow(
				"scraped contact never goes through useSend"
			);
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
			await expect(providers.optin.send(optInOutbound(extra))).rejects.toThrow(
				reason
			);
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

	it("asks again with the same key when the answer is lost", async () => {
		const keys: (string | undefined)[] = [];
		const provider = (statuses: number[]) =>
			new UseSendProvider({
				apiKey: API_KEY,
				gate: () => OPEN_GATE,
				post: (_url, init) => {
					keys.push(init.headers["Idempotency-Key"]);
					const status = statuses.shift() ?? 0;
					return status === 0
						? Promise.reject(new Error("timeout"))
						: Promise.resolve({
								ok: status === 200,
								status,
								json: () => Promise.resolve({ emailId: "us_msg_1" }),
							});
				},
			});
		expect(await provider([0, 504, 200]).send(optInOutbound())).toBe(
			"us_msg_1"
		);
		expect(keys).toEqual(new Array(3).fill("deal-invite-row1"));

		keys.length = 0;
		await expect(provider([]).send(optInOutbound())).rejects.toBeInstanceOf(
			NoAnswerError
		);
		expect(keys).toHaveLength(3);

		// useSend still works on the first request: the email may go out.
		await expect(
			provider([0, 409]).send(optInOutbound())
		).rejects.toBeInstanceOf(NoAnswerError);
		await expect(
			provider([409]).send(optInOutbound())
		).rejects.not.toBeInstanceOf(NoAnswerError);
	});

	it("is not built without a key, and sendProviders not while the gate is closed", () => {
		expect(
			() => new UseSendProvider({ apiKey: "  ", gate: () => OPEN_GATE })
		).toThrow("OUTREACH_USESEND_API_KEY is not set");
		expect(() =>
			sendProviders({
				apiKey: API_KEY,
				dir: "/out",
				gate: () => readSendGate({ DEALS_EMAIL_ENABLED: "true" }),
			})
		).toThrow("send gate is closed");
		expect(() =>
			sendProviders({ apiKey: undefined, dir: "/out", gate: () => OPEN_GATE })
		).toThrow("OUTREACH_USESEND_API_KEY is not set");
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
