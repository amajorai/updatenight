import {
	afterAll,
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
} from "bun:test";
import { signDealFormToken } from "@updatenight/db/deal-tokens";
import { setRows } from "../../test-fixtures/set-rows.ts";
import {
	app,
	CAMPAIGN,
	CONTACT,
	campaigns,
	contactRow,
	contacts,
	createdDeals,
	DAY,
	deals,
	END,
	expectNothingSecretLogged,
	formToken,
	OTHER_CAMPAIGN,
	OTHER_CONTACT,
	post,
	reads,
	resetDealsOwner,
	restoreDealsOwner,
	START,
	stubs,
	TOKEN_SECRET,
	tampered,
	unsubscribeToken,
	validBody,
	writes,
	writesTo,
} from "./deals-owner.fixtures.ts";
import { budgets, type Row } from "./deals-owner.memory.fixtures.ts";

beforeEach(resetDealsOwner);
afterEach(expectNothingSecretLogged);
afterAll(restoreDealsOwner);

// ---------------------------------------------------------------------------
// The form link
// ---------------------------------------------------------------------------

describe("form link checks", () => {
	it("answers the context of a valid link from the stored rows", async () => {
		const response = await post("/deals/submit/context", {
			token: formToken(),
		});
		expect(response.status).toBe(200);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		const body = (await response.json()) as Row;
		expect(body.merchant).toEqual({
			name: "Acme",
			url: "https://www.acme.com/",
			host: "acme.com",
		});
		expect(body.campaign).toMatchObject({
			slug: "12-12-2026",
			name: "12.12",
			countries: ["SG", "MY"],
			kinds: ["software"],
		});
		// One deal of this merchant is already in the campaign.
		expect(body.submitted).toBe(1);
		expect(body.remaining).toBe(4);
		// The checkout is off by default, so nothing is offered.
		expect(body.slots).toEqual([]);
	});

	it("gives every broken link the same answer and reads nothing", async () => {
		const valid = formToken();
		const answers = new Set<string>();
		for (const token of [
			undefined,
			"",
			"not-a-token",
			tampered(valid),
			`${valid.slice(0, -1)}${valid.endsWith("A") ? "B" : "A"}`,
			// An unsubscribe token cannot open the form.
			unsubscribeToken(),
			// Signed with another secret.
			signDealFormToken(
				{ current: "another-secret-another-secret-another" },
				{ contactId: CONTACT, campaignId: CAMPAIGN, expiresAt: END }
			),
			42,
			{ token: valid },
		]) {
			for (const path of ["/deals/submit/context", "/deals/submit"]) {
				const response = await post(path, validBody({ token }));
				expect(response.status).toBe(401);
				answers.add(await response.text());
			}
		}
		expect(answers.size).toBe(1);
		expect(reads).toEqual([]);
		expect(writes).toEqual([]);
		expect(createdDeals).toEqual([]);
		expect(budgets.size).toBe(0);
	});

	it("does not take the form token from the address", async () => {
		const token = formToken();
		const inQuery = await post(`/deals/submit/context?token=${token}`, {});
		expect(inQuery.status).toBe(401);
		const viaGet = await app.request(`/deals/submit/context?token=${token}`);
		expect(viaGet.status).toBe(404);
		const inHeader = await post(
			"/deals/submit/context",
			{},
			{ Authorization: `Bearer ${token}` }
		);
		expect(inHeader.status).toBe(401);
		expect(reads).toEqual([]);
	});

	it("refuses an expired link", async () => {
		const expired = formToken(CONTACT, CAMPAIGN, new Date(Date.now() - 1000));
		for (const path of ["/deals/submit/context", "/deals/submit"]) {
			const response = await post(path, validBody({ token: expired }));
			expect(response.status).toBe(410);
			expect(((await response.json()) as Row).reason).toBe("expired");
		}
		expect(reads).toEqual([]);
		expect(createdDeals).toEqual([]);
	});

	it("refuses a signed link once its campaign is closed or over", async () => {
		const [campaign] = campaigns;
		if (!campaign) {
			throw new Error("fixture");
		}
		campaign.status = "closed";
		expect((await post("/deals/submit", validBody())).status).toBe(410);
		campaign.status = "open";
		// An admin moved the end forward: the token's own expiry is later.
		campaign.endsAt = new Date(Date.now() - 1000);
		expect((await post("/deals/submit", validBody())).status).toBe(410);
		expect(createdDeals).toEqual([]);
	});

	it("refuses a signed link whose contact or campaign is gone", async () => {
		setRows(
			contacts,
			contacts.filter((row) => row._id !== CONTACT)
		);
		expect((await post("/deals/submit", validBody())).status).toBe(401);
		const gone = formToken(OTHER_CONTACT, "c0000000000000000000dead");
		expect(
			(await post("/deals/submit", validBody({ token: gone }))).status
		).toBe(401);
		expect(createdDeals).toEqual([]);
	});

	it("fails closed without the signing secret", async () => {
		const token = formToken();
		for (const secret of ["", "too-short"]) {
			process.env.DEALS_TOKEN_SECRET = secret;
			const response = await post("/deals/submit", validBody({ token }));
			expect(response.status).toBe(503);
		}
		expect(reads).toEqual([]);
		expect(createdDeals).toEqual([]);
	});

	it("keeps a link of the previous secret working after a rotation", async () => {
		const token = formToken();
		process.env.DEALS_TOKEN_SECRET = "the-new-secret-the-new-secret-the-new";
		expect((await post("/deals/submit/context", { token })).status).toBe(401);
		process.env.DEALS_TOKEN_SECRET_PREVIOUS = TOKEN_SECRET;
		expect((await post("/deals/submit/context", { token })).status).toBe(200);
	});
});

describe("deal submit", () => {
	it("stores a draft owner deal for the merchant and campaign of the link", async () => {
		const response = await post("/deals/submit", validBody());
		expect(response.status).toBe(201);
		const body = (await response.json()) as { deal: Row; ok: boolean };
		expect(body.ok).toBe(true);
		expect(body.deal.status).toBe("draft");
		expect(createdDeals).toHaveLength(1);
		expect(createdDeals[0]).toMatchObject({
			campaignId: CAMPAIGN,
			merchantName: "Acme",
			merchantUrl: "https://www.acme.com/",
			kind: "software",
			countries: ["SG"],
			headline: "30% off every plan",
			discountPercent: 30,
			code: "SAVE30",
			dealUrl: "https://acme.com/pricing",
			startsAt: START,
			endsAt: END,
			source: "owner",
			status: "draft",
			featured: "none",
			clicks: 0,
		});
	});

	it("ignores a merchant, campaign, status, source and position in the body", async () => {
		const response = await post(
			"/deals/submit",
			validBody({
				merchantName: "Somebody Else",
				merchantUrl: "https://other.example/",
				campaignId: OTHER_CAMPAIGN,
				campaign: "bfcm-2027",
				contactId: OTHER_CONTACT,
				status: "published",
				source: "admin",
				featured: "hero",
				sponsorshipId: "b".repeat(24),
				publishedAt: new Date().toISOString(),
				clicks: 9999,
			})
		);
		expect(response.status).toBe(201);
		const [stored] = createdDeals;
		expect(stored).toMatchObject({
			campaignId: CAMPAIGN,
			merchantName: "Acme",
			merchantUrl: "https://www.acme.com/",
			source: "owner",
			status: "draft",
			featured: "none",
			clicks: 0,
		});
		expect(stored?.sponsorshipId).toBeUndefined();
		expect(stored?.publishedAt).toBeUndefined();
	});

	it("a link of one campaign cannot put a deal into another", async () => {
		// The token names campaign one; a deal on the other campaign's link
		// needs that campaign's own token.
		await post("/deals/submit", validBody({ campaignId: OTHER_CAMPAIGN }));
		expect(createdDeals[0]?.campaignId).toBe(CAMPAIGN);
		const other = formToken(CONTACT, OTHER_CAMPAIGN);
		await post(
			"/deals/submit",
			validBody({ token: other, dealUrl: "https://acme.com/bfcm" })
		);
		expect(createdDeals[1]?.campaignId).toBe(OTHER_CAMPAIGN);
	});

	it("names the field of a value that cannot be stored", async () => {
		const cases: [Row, string][] = [
			[{ headline: "Hi" }, "headline"],
			[{ headline: "x".repeat(121) }, "headline"],
			[{ discountPercent: 150 }, "discountPercent"],
			[{ code: "<script>" }, "code"],
			[{ countries: [] }, "countries"],
			[{ countries: ["US"] }, "countries"],
			[{ dealUrl: "http://acme.com/pricing" }, "dealUrl"],
			[{ dealUrl: "https://evil.example/acme.com" }, "dealUrl"],
			[{ dealUrl: "javascript:alert(1)" }, "dealUrl"],
			[{ kind: "shop" }, "kind"],
			[{ startsAt: new Date(START.getTime() - DAY).toISOString() }, "startsAt"],
			[{ endsAt: new Date(END.getTime() + DAY).toISOString() }, "endsAt"],
			[{ endsAt: "2026-12-12" }, "endsAt"],
		];
		for (const [override, field] of cases) {
			const response = await post("/deals/submit", validBody(override));
			expect(response.status).toBe(400);
			const body = (await response.json()) as { fields: Row };
			expect(Object.keys(body.fields)).toContain(field);
		}
		expect(createdDeals).toEqual([]);
		// A refused form uses no rate limit budget.
		expect(budgets.size).toBe(0);
	});

	it("refuses a body that is not an object", async () => {
		for (const body of [null, [], "text", 7]) {
			const response = await post("/deals/submit", body);
			expect(response.status).toBe(401);
		}
		expect(createdDeals).toEqual([]);
	});

	it("answers a deal link that is already listed with 409", async () => {
		stubs.duplicateDeal = true;
		const response = await post("/deals/submit", validBody());
		expect(response.status).toBe(409);
		expect(((await response.json()) as Row).reason).toBe("duplicate");
		// No consent is recorded for a submit that stored nothing.
		expect(writesTo("MerchantContact")).toEqual([]);
	});

	it("stops at five deals of one merchant in one campaign", async () => {
		for (let i = 0; i < 4; i++) {
			deals.push({
				_id: `d1000000000000000000000${i}`,
				campaignId: CAMPAIGN,
				merchantUrl: "https://www.acme.com/",
				source: "owner",
				status: "draft",
			});
		}
		const response = await post("/deals/submit", validBody());
		expect(response.status).toBe(409);
		expect(((await response.json()) as Row).reason).toBe("limit");
		expect(createdDeals).toEqual([]);
	});

	it("limits the submits of one link per hour", async () => {
		// Deals of other merchants do not count for the cap of five, so the
		// limit that answers here is the one of the link.
		setRows(deals, []);
		const statuses: number[] = [];
		for (let i = 0; i < 7; i++) {
			const response = await post(
				"/deals/submit",
				validBody({ dealUrl: `https://acme.com/deal-${i}` }),
				{ "x-forwarded-for": `203.0.113.${i}` }
			);
			statuses.push(response.status);
			setRows(deals, []);
		}
		expect(statuses).toEqual([201, 201, 201, 201, 201, 429, 429]);
		expect(createdDeals).toHaveLength(5);
	});

	it("limits the submits of one address per hour across links", async () => {
		const statuses: number[] = [];
		for (let i = 0; i < 12; i++) {
			const contactId = `a1000000000000000000${String(i).padStart(4, "0")}`;
			contacts.push({
				_id: contactId,
				merchantUrl: `https://shop${i}.example/`,
				email: `deals@shop${i}.example`,
			});
			const response = await post(
				"/deals/submit",
				validBody({
					token: formToken(contactId),
					dealUrl: `https://shop${i}.example/deal`,
				}),
				{ "x-forwarded-for": "198.51.100.7" }
			);
			statuses.push(response.status);
		}
		expect(statuses.slice(0, 10)).toEqual(new Array(10).fill(201));
		expect(statuses.slice(10)).toEqual([429, 429]);
	});

	it("records the opt-in of a submit without touching an opt-out", async () => {
		contactRow().optedOut = true;
		await post("/deals/submit", validBody());
		expect(contactRow().consentSource).toBe("deal_submitted");
		expect(contactRow().consentAt).toBeInstanceOf(Date);
		expect(contactRow().optedOut).toBe(true);
		for (const write of writesTo("MerchantContact")) {
			expect(JSON.stringify(write.update)).not.toContain("optedOut");
		}
	});

	it("records the invite box as its own opt-in and keeps an earlier one", async () => {
		const earlier = new Date("2026-01-01T00:00:00.000Z");
		contactRow().consentAt = earlier;
		contactRow().consentSource = "slot_purchased";
		await post("/deals/submit", validBody());
		expect(contactRow().consentSource).toBe("slot_purchased");
		expect(contactRow().consentAt).toBe(earlier);
		await post(
			"/deals/submit",
			validBody({ inviteMe: true, dealUrl: "https://acme.com/second" })
		);
		expect(contactRow().consentSource).toBe("invite_checkbox");
		expect(contactRow().consentAt).not.toBe(earlier);
	});

	it("lists the deal of a merchant with a running Deal Pass as pass", async () => {
		contactRow().dealPassUntil = new Date(Date.now() + 30 * DAY);
		await post("/deals/submit", validBody());
		expect(createdDeals[0]?.featured).toBe("pass");
		expect(createdDeals[0]?.status).toBe("draft");
	});

	it("gives nothing for a Deal Pass that is over", async () => {
		contactRow().dealPassUntil = new Date(Date.now() - DAY);
		await post("/deals/submit", validBody());
		expect(createdDeals[0]?.featured).toBe("none");
	});
});
