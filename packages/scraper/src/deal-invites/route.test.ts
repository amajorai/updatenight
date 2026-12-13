import { describe, expect, it } from "bun:test";
import { DEFAULT_DEAL_INVITE_CONFIG } from "./config.ts";
import type {
	EmailProvider,
	OutboundMessage,
	ProviderRoute,
} from "./provider.ts";
import {
	assertCompliantMessage,
	hasConsent,
	type RoutableMessage,
	type RouteSettings,
	routeFor,
	SendRefusedError,
	sendRouted,
} from "./route.ts";
import type { InviteContact } from "./store.ts";
import { consentedContact, contact } from "./test-fixtures.ts";

const COLD_ON: RouteSettings = {
	coldPathEnabled: true,
	fromByRoute: DEFAULT_DEAL_INVITE_CONFIG.fromByRoute,
};

class SpyProvider implements EmailProvider {
	readonly dryRun = true;
	readonly name: string;
	readonly route: ProviderRoute;
	readonly messages: OutboundMessage[] = [];

	constructor(route: ProviderRoute) {
		this.route = route;
		this.name = `spy-${route}`;
	}

	send(message: OutboundMessage) {
		this.messages.push(message);
		return Promise.resolve(`${this.name}-${this.messages.length}`);
	}
}

function spies() {
	const optin = new SpyProvider("optin");
	const cold = new SpyProvider("cold");
	return { optin, cold, providers: { optin, cold } };
}

function message(
	to: InviteContact,
	extra: Partial<RoutableMessage> = {}
): RoutableMessage {
	return {
		outboundEmailId: "row1",
		campaignSlug: "12-12-2026",
		kind: "invite",
		to: to.email,
		subject: "<ADV> List your 12.12 deal on Update Night (Singapore)",
		headers: {
			"List-Unsubscribe": "<https://updatenight.com/deals/unsubscribe?t=1>",
			"List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
		},
		text: "t",
		html: "h",
		templateVersion: "v",
		...extra,
	};
}

describe("routeFor", () => {
	it("sends a scraped contact without consent the cold route, never useSend", () => {
		// Every way a scraped address can look: a contact page, a footer, an
		// about page, a social profile. None of them is consent.
		const sources = [
			"https://a.io/contact",
			"https://a.io/",
			"https://a.io/about",
			"https://x.com/a",
		];
		for (const emailSource of sources) {
			const scraped = contact("a.io", { emailSource });
			expect(hasConsent(scraped)).toBe(false);
			expect(routeFor(scraped)).toBe("cold");
		}
	});

	it("needs a valid consent time and a known source together", () => {
		const at = new Date("2026-11-01T00:00:00.000Z");
		expect(routeFor(contact("a.io", { consentAt: at }))).toBe("cold");
		expect(
			routeFor(contact("a.io", { consentSource: "listing_claimed" }))
		).toBe("cold");
		expect(
			routeFor(
				contact("a.io", {
					consentAt: new Date("invalid"),
					consentSource: "listing_claimed",
				})
			)
		).toBe("cold");
		const madeUp = {
			...contact("a.io", { consentAt: at }),
			consentSource: "scraped",
		} as unknown as InviteContact;
		expect(routeFor(madeUp)).toBe("cold");
		expect(routeFor(consentedContact("a.io"))).toBe("optin");
	});

	it("takes an opted out contact off useSend even with consent", () => {
		expect(routeFor(consentedContact("a.io", { optedOut: true }))).toBe("cold");
	});
});

describe("sendRouted", () => {
	it("hands a scraped contact to the cold provider and never to useSend", async () => {
		const { optin, cold, providers } = spies();
		const scraped = contact("a.io");
		const sent = await sendRouted(
			providers,
			scraped,
			message(scraped),
			COLD_ON
		);
		expect(sent).toEqual({
			route: "cold",
			provider: "spy-cold",
			providerId: "spy-cold-1",
		});
		expect(optin.messages).toHaveLength(0);
		expect(cold.messages[0]).toMatchObject({
			route: "cold",
			from: COLD_ON.fromByRoute.cold,
			to: "hello@a.io",
		});
	});

	it("hands an opted-in owner to useSend with the useSend sender", async () => {
		const { optin, cold, providers } = spies();
		const owner = consentedContact("owner.io");
		const sent = await sendRouted(providers, owner, message(owner), COLD_ON);
		expect(sent.route).toBe("optin");
		expect(cold.messages).toHaveLength(0);
		expect(optin.messages[0]).toMatchObject({
			route: "optin",
			from: COLD_ON.fromByRoute.optin,
		});
	});

	it("refuses a scraped contact while the cold path is off", async () => {
		const { optin, cold, providers } = spies();
		const scraped = contact("a.io");
		await expect(
			sendRouted(providers, scraped, message(scraped), {
				...COLD_ON,
				coldPathEnabled: false,
			})
		).rejects.toThrow("cold path is off");
		expect(DEFAULT_DEAL_INVITE_CONFIG.coldPathEnabled).toBe(false);
		await expect(
			sendRouted(
				providers,
				scraped,
				message(scraped),
				DEFAULT_DEAL_INVITE_CONFIG
			)
		).rejects.toBeInstanceOf(SendRefusedError);
		expect(optin.messages).toHaveLength(0);
		expect(cold.messages).toHaveLength(0);
	});

	it("refuses a useSend provider in the cold slot, so a scraped contact cannot reach it", async () => {
		const optin = new SpyProvider("optin");
		const scraped = contact("a.io");
		await expect(
			sendRouted({ optin, cold: optin }, scraped, message(scraped), COLD_ON)
		).rejects.toThrow("serves the optin route, not cold");
		expect(optin.messages).toHaveLength(0);
	});

	it("refuses a cold provider in the useSend slot", async () => {
		const cold = new SpyProvider("cold");
		const owner = consentedContact("owner.io");
		await expect(
			sendRouted({ optin: cold, cold }, owner, message(owner), COLD_ON)
		).rejects.toThrow("serves the cold route, not optin");
		expect(cold.messages).toHaveLength(0);
	});

	it("never mails an opted out, bounced or complained contact", async () => {
		const { optin, cold, providers } = spies();
		for (const flags of [
			{ optedOut: true },
			{ bounced: true },
			{ complained: true },
		]) {
			const owner = consentedContact("owner.io", flags);
			await expect(
				sendRouted(providers, owner, message(owner), COLD_ON)
			).rejects.toThrow("opted out, bounced or complained");
		}
		expect(optin.messages).toHaveLength(0);
		expect(cold.messages).toHaveLength(0);
	});

	it("sends only to the contact's own address", async () => {
		const { optin, providers } = spies();
		const owner = consentedContact("owner.io");
		await expect(
			sendRouted(
				providers,
				owner,
				message(owner, { to: "someone@else.io" }),
				COLD_ON
			)
		).rejects.toThrow("not the contact's address");
		await sendRouted(
			providers,
			owner,
			message(owner, { to: " HELLO@owner.io " }),
			COLD_ON
		);
		expect(optin.messages).toHaveLength(1);
	});
});

describe("assertCompliantMessage", () => {
	const owner = consentedContact("owner.io");

	it("passes the rendered shape", () => {
		expect(() => assertCompliantMessage(message(owner))).not.toThrow();
	});

	it("needs the subject to start with exactly <ADV>", () => {
		for (const subject of [
			"List your 12.12 deal",
			" <ADV> List your 12.12 deal",
			"<adv> List your 12.12 deal",
			"[ADV] List your 12.12 deal",
			"<ADV> one\r\nBcc: x@y.z",
		]) {
			expect(() => assertCompliantMessage(message(owner, { subject }))).toThrow(
				SendRefusedError
			);
		}
	});

	it("needs one-click unsubscribe headers with an https link", () => {
		const bad: Record<string, string>[] = [
			{},
			{ "List-Unsubscribe": "<https://u.test/x>" },
			{
				"List-Unsubscribe": "<http://u.test/x>",
				"List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
			},
			{
				"List-Unsubscribe": "https://u.test/x",
				"List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
			},
			{
				"List-Unsubscribe": "<https://u.test/x>",
				"List-Unsubscribe-Post": "List-Unsubscribe=Yes",
			},
		];
		for (const headers of bad) {
			expect(() => assertCompliantMessage(message(owner, { headers }))).toThrow(
				SendRefusedError
			);
		}
	});

	it("is checked before any provider sees the message", async () => {
		const { optin, providers } = spies();
		await expect(
			sendRouted(
				providers,
				owner,
				message(owner, { subject: "No label" }),
				COLD_ON
			)
		).rejects.toThrow("<ADV>");
		expect(optin.messages).toHaveLength(0);
	});
});
