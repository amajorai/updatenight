import { describe, expect, it } from "bun:test";
import {
	type DealTokenKeys,
	verifyDealToken,
} from "@updatenight/db/deal-tokens";
import { DEFAULT_SITE_URL } from "@updatenight/env/site";
import {
	type DealInvitesCommandOptions,
	planDealInvitesCommand,
} from "./command.ts";
import { DEFAULT_DEAL_INVITE_CONFIG } from "./config.ts";
import {
	DEFAULT_API_URL,
	publicOrigin,
	readLinkOrigins,
	signedInviteLinks,
} from "./links.ts";
import { assertCompliantMessage } from "./route.ts";
import { renderDealEmail, TEMPLATE_VERSION } from "./template.ts";
import { campaign12, consentedContact } from "./test-fixtures.ts";

const SECRET = "test-secret-for-deal-links-0123456789abcdef";
const KEYS: DealTokenKeys = { current: SECRET };
const CONTACT_ID = "65a1b2c3d4e5f60718293a4b";
const OTHER_CONTACT_ID = "65a1b2c3d4e5f60718293a4c";
const CAMPAIGN_OBJECT_ID = "75a1b2c3d4e5f60718293a4b";
const BEFORE_END = new Date("2026-12-01T00:00:00.000Z");
const AFTER_END = new Date("2026-12-13T00:00:00.000Z");
const LOCAL_DB = "mongodb://localhost:27018/updatenight-deals-test";

const campaign = campaign12({ _id: CAMPAIGN_OBJECT_ID });
const owner = consentedContact("owner.io", { _id: CONTACT_ID });

function links() {
	return signedInviteLinks({
		keys: KEYS,
		siteUrl: DEFAULT_SITE_URL,
		apiUrl: DEFAULT_API_URL,
	});
}

function tokenOf(url: string): string {
	return new URL(url).searchParams.get("token") ?? "";
}

describe("signedInviteLinks", () => {
	it("signs a form link for this contact and campaign that ends with the campaign", async () => {
		const set = await links()(owner, campaign);
		expect(
			set.formUrl.startsWith(`${DEFAULT_SITE_URL}/deals/submit?token=`)
		).toBe(true);
		const verdict = verifyDealToken(
			KEYS,
			tokenOf(set.formUrl),
			"deal-form",
			BEFORE_END
		);
		expect(verdict.ok).toBe(true);
		if (verdict.ok) {
			expect(verdict.claims.contactId).toBe(CONTACT_ID);
			expect(verdict.claims.campaignId).toBe(CAMPAIGN_OBJECT_ID);
			expect(verdict.claims.expiresAt).toEqual(campaign.endsAt);
		}
		expect(
			verifyDealToken(KEYS, tokenOf(set.formUrl), "deal-form", AFTER_END)
		).toEqual({ ok: false, reason: "expired" });
	});

	it("signs an unsubscribe link that never expires and can do nothing else", async () => {
		const set = await links()(owner, campaign);
		const token = tokenOf(set.unsubscribeUrl);
		const later = new Date("2036-01-01T00:00:00.000Z");
		const verdict = verifyDealToken(KEYS, token, "unsubscribe", later);
		expect(verdict.ok).toBe(true);
		if (verdict.ok) {
			expect(verdict.claims.contactId).toBe(CONTACT_ID);
			expect(verdict.claims.campaignId).toBeNull();
		}
		// Neither token opens what the other opens.
		expect(verifyDealToken(KEYS, token, "deal-form", BEFORE_END).ok).toBe(
			false
		);
		expect(
			verifyDealToken(KEYS, tokenOf(set.formUrl), "unsubscribe", BEFORE_END).ok
		).toBe(false);
	});

	it("points the body link at the page and the one-click header at the API, with one token", async () => {
		const set = await links()(owner, campaign);
		expect(
			set.unsubscribeUrl.startsWith(
				`${DEFAULT_SITE_URL}/deals/unsubscribe?token=`
			)
		).toBe(true);
		expect(
			set.oneClickUnsubscribeUrl?.startsWith(
				`${DEFAULT_API_URL}/api/deals/unsubscribe?token=`
			)
		).toBe(true);
		expect(tokenOf(set.oneClickUnsubscribeUrl ?? "")).toBe(
			tokenOf(set.unsubscribeUrl)
		);
	});

	it("gives every contact its own tokens", async () => {
		const other = consentedContact("other.io", { _id: OTHER_CONTACT_ID });
		const first = await links()(owner, campaign);
		const second = await links()(other, campaign);
		expect(tokenOf(first.formUrl)).not.toBe(tokenOf(second.formUrl));
		expect(tokenOf(first.unsubscribeUrl)).not.toBe(
			tokenOf(second.unsubscribeUrl)
		);
	});

	it("renders an email whose header carries the one-click address and whose body carries the page", async () => {
		const email = await renderDealEmail("invite", owner, campaign, links());
		const set = await links()(owner, campaign);
		expect(email.headers).toEqual({
			"List-Unsubscribe": `<${set.oneClickUnsubscribeUrl}>`,
			"List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
		});
		expect(email.text).toContain(set.unsubscribeUrl);
		expect(email.text).toContain(set.formUrl);
		expect(email.text).not.toContain("/api/deals/unsubscribe");
		expect(email.subject.startsWith("<ADV> ")).toBe(true);
		expect(email.text).toContain("Update Night, A Major Pte. Ltd., Singapore");
		expect(() =>
			assertCompliantMessage({
				outboundEmailId: "row1",
				campaignSlug: campaign.slug,
				kind: "invite",
				to: owner.email,
				...email,
			})
		).not.toThrow();
	});

	it("throws without a usable secret or with ids that are not stored ids", () => {
		const unsigned = signedInviteLinks({
			keys: null,
			siteUrl: DEFAULT_SITE_URL,
			apiUrl: DEFAULT_API_URL,
		});
		expect(() => unsigned(owner, campaign)).toThrow("DEALS_TOKEN_SECRET");
		expect(() =>
			links()(consentedContact("x.io", { _id: "m0001" }), campaign)
		).toThrow("contactId");
		const message = (() => {
			try {
				unsigned(owner, campaign);
				return "";
			} catch (error) {
				return (error as Error).message;
			}
		})();
		expect(message).not.toContain(SECRET);
	});
});

describe("publicOrigin", () => {
	it("takes an https origin and drops a trailing slash", () => {
		expect(publicOrigin("X", "https://app.updatenight.com/")).toBe(
			"https://app.updatenight.com"
		);
		expect(publicOrigin("X", " https://api.updatenight.com ")).toBe(
			"https://api.updatenight.com"
		);
	});

	it("refuses http, a path, a query, a user name and plain text", () => {
		const bad = [
			"http://app.updatenight.com",
			"https://app.updatenight.com/deals",
			"https://app.updatenight.com/?next=https://evil.example",
			"https://user:pass@app.updatenight.com",
			"https://app.updatenight.com/#x",
			"app.updatenight.com",
			"javascript:alert(1)",
			"",
		];
		for (const value of bad) {
			expect(() => publicOrigin("DEALS_PUBLIC_SITE_URL", value)).toThrow(
				"DEALS_PUBLIC_SITE_URL"
			);
		}
	});

	it("reads the addresses from the environment, with the live defaults", () => {
		expect(readLinkOrigins({})).toEqual({
			siteUrl: DEFAULT_SITE_URL,
			apiUrl: DEFAULT_API_URL,
		});
		expect(
			readLinkOrigins({
				DEALS_PUBLIC_SITE_URL: "https://staging.example.org",
				DEALS_PUBLIC_API_URL: " ",
			})
		).toEqual({
			siteUrl: "https://staging.example.org",
			apiUrl: DEFAULT_API_URL,
		});
	});

	it("falls back to the server's SITE_URL when DEALS_PUBLIC_SITE_URL is not set", () => {
		expect(readLinkOrigins({ SITE_URL: "https://updatenight.com/" })).toEqual({
			siteUrl: "https://updatenight.com",
			apiUrl: DEFAULT_API_URL,
		});
		expect(
			readLinkOrigins({
				SITE_URL: "https://updatenight.com",
				DEALS_PUBLIC_SITE_URL: "https://deals.example.org",
			}).siteUrl
		).toBe("https://deals.example.org");
		expect(readLinkOrigins({ DEALS_PUBLIC_SITE_URL: " " }).siteUrl).toBe(
			DEFAULT_SITE_URL
		);
	});
});

describe("planDealInvitesCommand", () => {
	const DELIVER: DealInvitesCommandOptions = {
		campaign: "12-12-2026",
		kind: "invite",
		deliver: true,
	};
	const DRY: DealInvitesCommandOptions = {
		campaign: "12-12-2026",
		kind: "invite",
	};
	const OPEN = {
		DEALS_EMAIL_ENABLED: "true",
		DEALS_EMAIL_TEMPLATE_APPROVED: TEMPLATE_VERSION,
		DEALS_TOKEN_SECRET: SECRET,
		OUTREACH_USESEND_API_KEY: "us_test_key_never_real_0123456789",
		DATABASE_URL: LOCAL_DB,
	};

	it("is a dry run by default: no switch set, both providers dry", () => {
		const plan = planDealInvitesCommand(
			DELIVER,
			{ DATABASE_URL: LOCAL_DB },
			"/out"
		);
		expect(plan.mode).toBe("dry run");
		expect(plan.gate.open).toBe(false);
		expect(plan.providers.optin.dryRun).toBe(true);
		expect(plan.providers.cold.dryRun).toBe(true);
		expect(plan.notes[0]).toContain("sending is OFF");
	});

	it("stays a dry run with only one switch, a wrong approval, or --dry-run", () => {
		const cases: [DealInvitesCommandOptions, Record<string, string>][] = [
			[DELIVER, { ...OPEN, DEALS_EMAIL_ENABLED: "false" }],
			[DELIVER, { ...OPEN, DEALS_EMAIL_ENABLED: "1" }],
			[DELIVER, { ...OPEN, DEALS_EMAIL_TEMPLATE_APPROVED: "" }],
			[DELIVER, { ...OPEN, DEALS_EMAIL_TEMPLATE_APPROVED: "yes" }],
			[
				DELIVER,
				{ ...OPEN, DEALS_EMAIL_TEMPLATE_APPROVED: "deal-invite-2026-11-29.1" },
			],
			// --dry-run wins over both switches.
			[DRY, OPEN],
		];
		for (const [options, env] of cases) {
			const plan = planDealInvitesCommand(options, env, "/out");
			expect(plan.mode).toBe("dry run");
			expect(plan.providers.optin.dryRun).toBe(true);
			expect(plan.providers.cold.dryRun).toBe(true);
		}
	});

	it("refuses a dry run on any database but the local one on port 27018", () => {
		const urls = [
			"",
			"mongodb://localhost:27017/updatenight",
			"mongodb://localhost/updatenight",
			"mongodb+srv://u:p@cluster0.example.net/updatenight",
			"mongodb://db.example.net:27018/updatenight",
		];
		for (const DATABASE_URL of urls) {
			expect(() =>
				planDealInvitesCommand(DRY, { DATABASE_URL }, "/out")
			).toThrow("port 27018");
			expect(() =>
				planDealInvitesCommand(DELIVER, { DATABASE_URL }, "/out")
			).toThrow("port 27018");
		}
	});

	it("uses signed links in a dry run when the secret is set, stand-ins when not", async () => {
		const signed = planDealInvitesCommand(
			DRY,
			{ DATABASE_URL: LOCAL_DB, DEALS_TOKEN_SECRET: SECRET },
			"/out"
		);
		const set = await signed.links(owner, campaign);
		expect(
			verifyDealToken(KEYS, tokenOf(set.formUrl), "deal-form", BEFORE_END).ok
		).toBe(true);
		const standIn = planDealInvitesCommand(
			DRY,
			{ DATABASE_URL: LOCAL_DB },
			"/out"
		);
		const fake = await standIn.links(owner, campaign);
		expect(fake.formUrl).toContain("token=DRY-RUN-");
		expect(standIn.notes.join(" ")).toContain("stand-in");
	});

	// runDealInvitesCommand passes process.env to this plan, so these are the
	// links a real run writes or sends.
	it("points the links at DEALS_PUBLIC_SITE_URL, else SITE_URL, else the default", async () => {
		const formOf = async (env: Record<string, string>) =>
			(
				await planDealInvitesCommand(DELIVER, env, "/out").links(
					owner,
					campaign
				)
			).formUrl;
		expect(await formOf(OPEN)).toStartWith(`${DEFAULT_SITE_URL}/deals/submit?`);
		expect(
			await formOf({ ...OPEN, SITE_URL: "https://updatenight.com" })
		).toStartWith("https://updatenight.com/deals/submit?");
		expect(
			await formOf({
				...OPEN,
				SITE_URL: "https://updatenight.com",
				DEALS_PUBLIC_SITE_URL: "https://deals.example.org",
			})
		).toStartWith("https://deals.example.org/deals/submit?");
		const dry = planDealInvitesCommand(
			DRY,
			{ DATABASE_URL: LOCAL_DB, SITE_URL: "https://updatenight.com" },
			"/out"
		);
		expect((await dry.links(owner, campaign)).unsubscribeUrl).toStartWith(
			"https://updatenight.com/deals/unsubscribe?"
		);
	});

	it("sends only with both switches, the secret and the key: useSend delivers, cold stays dry", () => {
		const plan = planDealInvitesCommand(DELIVER, OPEN, "/out");
		expect(plan.mode).toBe("send");
		expect(plan.gate.open).toBe(true);
		expect(plan.providers.optin.dryRun).toBe(false);
		expect(plan.providers.optin.name).toBe("usesend");
		expect(plan.providers.cold.dryRun).toBe(true);
	});

	it("refuses to send without the signing secret or the key, instead of sending something weaker", () => {
		expect(() =>
			planDealInvitesCommand(
				DELIVER,
				{ ...OPEN, DEALS_TOKEN_SECRET: "" },
				"/out"
			)
		).toThrow("DEALS_TOKEN_SECRET");
		expect(() =>
			planDealInvitesCommand(
				DELIVER,
				{ ...OPEN, DEALS_TOKEN_SECRET: "too-short" },
				"/out"
			)
		).toThrow("DEALS_TOKEN_SECRET");
		expect(() =>
			planDealInvitesCommand(
				DELIVER,
				{ ...OPEN, OUTREACH_USESEND_API_KEY: "" },
				"/out"
			)
		).toThrow("OUTREACH_USESEND_API_KEY is not set");
		// The key of account mail is not the outreach key.
		const { OUTREACH_USESEND_API_KEY: outreachKey, ...withoutOutreach } = OPEN;
		expect(() =>
			planDealInvitesCommand(
				DELIVER,
				{ ...withoutOutreach, USESEND_API_KEY: outreachKey },
				"/out"
			)
		).toThrow("OUTREACH_USESEND_API_KEY is not set");
	});

	it("sends from OUTREACH_EMAIL_FROM when it is set, else the default", () => {
		const from = "Update Night <deals@hello.updatenight.com>";
		expect(
			planDealInvitesCommand(DELIVER, OPEN, "/out").config.fromByRoute.optin
		).toBe(DEFAULT_DEAL_INVITE_CONFIG.fromByRoute.optin);
		const plan = planDealInvitesCommand(
			DELIVER,
			{ ...OPEN, OUTREACH_EMAIL_FROM: ` ${from} ` },
			"/out"
		);
		expect(plan.config.fromByRoute.optin).toBe(from);
		expect(plan.config.fromByRoute.cold).toBe(
			DEFAULT_DEAL_INVITE_CONFIG.fromByRoute.cold
		);
		expect(DEFAULT_DEAL_INVITE_CONFIG.fromByRoute.optin).toContain(
			"@hello.updatenight.com>"
		);
	});

	it("never prints a secret in its notes", () => {
		for (const options of [DELIVER, DRY]) {
			const notes = planDealInvitesCommand(options, OPEN, "/out").notes.join(
				" "
			);
			expect(notes).not.toContain(SECRET);
			expect(notes).not.toContain(OPEN.OUTREACH_USESEND_API_KEY);
		}
	});
});
