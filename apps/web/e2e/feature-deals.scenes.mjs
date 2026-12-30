// Seasonal deals (#172): the calendar of coming sales, /deals with and without
// a campaign, proposing a deal and everything it refuses, a merchant's own
// link, the admin review, and the prices and caps of the pricing and sponsor
// pages. No checkout is ever started.

import { createHmac } from "node:crypto";
import { mongo, mongoJson } from "./real-site.stack.mjs";

const SECRET = "made-up-deals-secret-for-the-tests-0001";

export const alone = true; // it empties lists that others fill
export const switches = {
	DEALS_CHECKOUT_ENABLED: "true",
	DEALS_TOKEN_SECRET: SECRET,
};

const DAY_MS = 86_400_000;
const at = (days) => new Date(Date.now() + days * DAY_MS).toISOString();
// What a datetime field takes, some days from now.
const local = (days) => at(days).slice(0, 16);
const ids = {};
const INVITE_BOX = /Invite me/;
const ROW_BOX = /^Select row/;

export function prepare() {
	// Places already taken, before the sponsor page is read the first time.
	mongo(`
		const base = { status: "active", startsAt: new Date(), endsAt: new Date(${Date.now() + 20 * DAY_MS}), companyName: "Harbour Hosting", websiteUrl: "https://example.com", ctaText: "See it", ctaUrl: "https://example.com", adCopy: "Made-up hosting." };
		db.sponsorships.insertMany([
			...[1, 2, 3, 4, 5].map(() => ({ ...base, slot: "starter", kind: "skill" })),
			{ ...base, slot: "starter", kind: "tool" },
			{ ...base, slot: "platinum" },
		]);
	`);
}

const clear = () =>
	mongo(
		"db.deals.deleteMany({}); db.campaigns.deleteMany({}); db.merchantcontacts.deleteMany({}); db.public_write_budgets.deleteMany({});"
	);

async function campaign(root, slug, name, more) {
	const made = await root.call("POST", "/admin/campaigns", {
		countries: ["WW"],
		kinds: ["software", "shop"],
		name,
		slug,
		...more,
	});
	ids[slug] = made?.campaign?._id;
}

async function deal(root, merchant, headline, more) {
	const host = merchant.toLowerCase().replaceAll(" ", "-");
	await root.call("POST", "/admin/deals", {
		campaignId: ids["lantern-week"],
		countries: ["WW"],
		dealUrl: `https://${host}.example/sale`,
		endsAt: at(12),
		headline,
		kind: "software",
		merchantName: merchant,
		merchantUrl: `https://${host}.example`,
		startsAt: at(-1),
		status: "published",
		...more,
	});
}

async function seedSales(root) {
	clear();
	await campaign(root, "lantern-week", "Lantern Week", {
		description: "A made-up week of deals on tools people use at night.",
		endsAt: at(12),
		inviteAt: at(-30),
		reminderAt: at(-7),
		startsAt: at(-1),
		status: "open",
	});
	await campaign(root, "harbour-days", "Harbour Days", {
		countries: ["SG", "MY"],
		endsAt: at(16),
		inviteAt: at(-5),
		kinds: ["software"],
		reminderAt: at(3),
		startsAt: at(14),
		status: "upcoming",
	});
	await campaign(root, "spring-sale", "Spring Sale", {
		endsAt: at(95),
		inviteAt: at(60),
		reminderAt: at(75),
		startsAt: at(90),
		status: "upcoming",
	});
	await deal(root, "Kettle Cloud", "Half price on every yearly plan", {
		category: "developer-tools",
		discountPercent: 50,
		featured: "hero",
	});
	await deal(root, "Paper Kite", "Three months free on the team plan", {
		code: "KITE3",
		featured: "pass",
	});
	await deal(root, "Night Ferry", "30% off the desktop app", {
		discountPercent: 30,
		featured: "featured",
	});
	await deal(
		root,
		"A Very Long Merchant Name Company Of The Far Northern Harbour",
		"Buy one year of the hosted plan and get the second year at a quarter of its price",
		{ code: "SUPERLONGDISCOUNTCODE2026XYZ", countries: ["SG", "MY"] }
	);
}

const alertText = (page, text) =>
	page.getByRole("alert").filter({ hasText: text }).first().waitFor();

async function fill(page, values) {
	for (const [id, value] of Object.entries(values)) {
		await page.locator(`#${id}`).fill(value);
	}
}

const send = (page) =>
	page.getByRole("button", { name: "Send in this deal" }).click();

function token(purpose, contactId, campaignId, expiry) {
	const key = createHmac("sha256", SECRET)
		.update(`updatenight-deals-token-key\nv1\n${purpose}`)
		.digest();
	const signed = createHmac("sha256", key)
		.update(
			[
				"updatenight-deals-token",
				"v1",
				purpose,
				contactId,
				campaignId,
				expiry,
			].join("\n")
		)
		.digest("base64url");
	const code = purpose === "deal-form" ? "f" : "u";
	return `v1.${code}.${contactId}.${campaignId}.${expiry}.${signed}`;
}

const played = [
	{
		// The unknown link is meant to be refused.
		expected: [
			"answered 400",
			"status of 400",
			"answered 401",
			"status of 401",
		],
		name: "no-sale",
		play: async ({ open, page, shot }) => {
			clear();
			await open("/deals");
			await page.getByRole("heading", { name: "Coming sales" }).waitFor();
			await shot("1-deals-no-sale", { fullPage: true });
			await open("/deals/submit");
			await shot("2-submit-signed-out", { fullPage: true });
			await open("/deals/submit?token=not-a-link");
			await page.getByText("This link is not valid").waitFor();
			await shot("3-bad-link");
			await open("/deals/unsubscribe?token=not-a-link");
			await page.getByText("This unsubscribe link is not valid").waitFor();
			await shot("4-bad-unsubscribe");
		},
	},
	{
		as: "ada",
		name: "no-sale-member",
		play: async ({ open, page, shot }) => {
			await open("/deals/submit");
			await page.getByText("No sale takes deals right now").waitFor();
			await shot("submit-no-sale", { fullPage: true });
		},
	},
	{
		// The campaign that does not exist.
		expected: ["answered 404", "status of 404"],
		name: "sales",
		play: async ({ open, page, shot, site }) => {
			await seedSales(site.people.root);
			await open("/deals");
			await page.getByText("Half price on every yearly plan").first().waitFor();
			await shot("1-deals", { fullPage: true });
			// Every spot is sold in USD only.
			await page.locator("#owners").scrollIntoViewIfNeeded();
			await page.getByText("Get featured").waitFor();
			if ((await page.getByRole("button", { name: "SGD" }).count()) > 0) {
				throw new Error("Prices in SGD, which nobody can pay");
			}
			await shot("2-prices");
			await open("/deals?country=MY");
			await shot("3-malaysia", { fullPage: true });
			await open("/deals?country=JP&kind=shop");
			await shot("4-none", { fullPage: true });
			await open("/deals/harbour-days");
			await shot("5-invited-not-started", { fullPage: true });
			await open("/deals/spring-sale");
			await shot("6-not-yet", { fullPage: true });
			await open("/deals/no-such-sale");
			await shot("7-no-such-sale");
		},
	},
	{
		as: "ada",
		// Every refusal of the form, and the hour's limit.
		expected: [
			"answered 400",
			"status of 400",
			"answered 409",
			"status of 409",
			"answered 429",
			"status of 429",
			"answered 401",
			"status of 401",
		],
		name: "propose",
		play: async ({ context, open, page, shot, site }) => {
			await open("/deals/submit?campaign=lantern-week");
			await shot("01-form", { fullPage: true });
			await send(page);
			await alertText(page, "Check the marked fields");
			await shot("02-empty", { fullPage: true });
			await page.getByRole("checkbox", { name: "Worldwide" }).click();
			await fill(page, {
				dealUrl: "http://lantern-lamps.example/sale",
				discountPercent: "150",
				headline: "Short",
				merchantName: "Lantern Lamps",
				merchantUrl: "lantern-lamps.example",
			});
			await send(page);
			await alertText(page, "Use a whole number from 1 to 100");
			await shot("03-wrong-values", { fullPage: true });

			await page.getByRole("checkbox", { name: "Worldwide" }).click();
			await page.locator("#kind").selectOption("shop");
			const good = {
				code: "LAMP20",
				dealUrl: "https://lantern-lamps.example/sale",
				discountPercent: "20",
				headline: "20% off every lamp until the week ends",
				merchantUrl: "https://lantern-lamps.example",
			};
			// What only the server checks, one at a time.
			const refused = async (name, values, words) => {
				await fill(page, { ...good, endsAt: "", startsAt: "", ...values });
				await send(page);
				await alertText(page, words);
				await shot(name, { fullPage: true });
			};
			await refused("04-code", { code: "<<half>>" }, "A code holds letters");
			await refused(
				"05-other-domain",
				{ dealUrl: "https://somewhere-else.example/sale" },
				"or on a known checkout site"
			);
			await refused(
				"06-website-port",
				{ merchantUrl: "https://lantern-lamps.example:8443" },
				"must not name a port"
			);
			await refused("07-early", { startsAt: local(-9) }, "before the campaign");
			await refused("08-late", { endsAt: local(30) }, "after the campaign");
			await refused(
				"09-end-before-start",
				{ endsAt: local(2), startsAt: local(5) },
				"after the start"
			);

			await fill(page, { ...good, endsAt: "", startsAt: "" });
			await send(page);
			await page.getByText("Your deal is sent in").waitFor();
			await page.getByText(good.headline).waitFor();
			await shot("10-sent", { fullPage: true });
			await page.getByRole("button", { name: "Propose another deal" }).click();
			await fill(page, { ...good, merchantName: "Lantern Lamps" });
			await page.locator("#kind").selectOption("shop");
			await send(page);
			await alertText(page, "Somebody already sent in this deal link");
			await shot("11-duplicate", { fullPage: true });
			for (let again = 0; again < 4; again += 1) {
				const answer = page.waitForResponse((res) =>
					res.url().endsWith("/api/deals/propose")
				);
				await send(page);
				await answer;
			}
			await alertText(page, "Too many submits");
			await shot("12-too-many", { fullPage: true });

			mongo("db.public_write_budgets.deleteMany({})");
			await page.locator("#campaign").selectOption("harbour-days");
			await shot("13-other-sale", { fullPage: true });
			await page.getByRole("checkbox", { name: "Singapore" }).click();
			await fill(page, {
				dealUrl: "https://lantern-lamps.example/harbour",
			});
			mongo(
				'db.campaigns.updateOne({ slug: "harbour-days" }, { $set: { status: "closed" } })'
			);
			await send(page);
			await alertText(page, "does not take deals right now");
			await shot("14-closed-meanwhile", { fullPage: true });
			mongo(
				'db.campaigns.updateOne({ slug: "harbour-days" }, { $set: { status: "upcoming" } })'
			);
			const cookies = await context.cookies();
			await context.clearCookies();
			await send(page);
			await alertText(page, "You are signed out");
			await shot("15-signed-out");
			await context.addCookies(cookies);

			// Up to the most one member can propose, the rest through the API.
			for (const n of [2, 3, 4, 5]) {
				mongo("db.public_write_budgets.deleteMany({})");
				await site.people.ada.call("POST", "/deals/propose", {
					campaign: "lantern-week",
					countries: ["WW"],
					dealUrl: `https://lantern-lamps.example/offer-${n}`,
					headline: `Offer number ${n} on the lamps`,
					kind: "shop",
					merchantName: "Lantern Lamps",
					merchantUrl: "https://lantern-lamps.example",
				});
			}
			await open("/deals/submit?campaign=lantern-week");
			await page.getByText("You already proposed 5 deals").waitFor();
			await shot("16-limit", { fullPage: true });
		},
	},
	{
		name: "merchant-link",
		play: async ({ open, page, shot }) => {
			const contact = mongoJson(`
				JSON.stringify(String(db.merchantcontacts.insertOne({ merchantName: "Kettle Works", merchantUrl: "https://kettle-works.example", email: "deals@kettle-works.example", emailSource: "https://kettle-works.example/contact", optedOut: false, createdAt: new Date() }).insertedId))
			`);
			const end = Math.floor(Date.now() / 1000) + 12 * 86_400;
			const link = token("deal-form", contact, ids["lantern-week"], `${end}`);
			await open(`/deals/submit?token=${link}`);
			const button = page.getByRole("button", { name: "List this deal" });
			await button.waitFor();
			await shot("1-form", { fullPage: true });
			await button.click();
			await alertText(page, "Check the marked fields");
			await shot("2-empty", { fullPage: true });
			await fill(page, {
				dealUrl: "https://kettle-works.example/week",
				headline: "Two kettles for the price of one",
			});
			await page.locator("#kind").selectOption("shop");
			await page.getByRole("checkbox", { name: INVITE_BOX }).click();
			await button.click();
			await page.getByText("Your deal is saved").waitFor();
			await page.getByText("Move your deal up").waitFor();
			await shot("3-saved-and-offers", { fullPage: true });
			await open("/deals/submit?paid=1");
			await shot("4-paid-notice");
			await open(
				`/deals/unsubscribe?token=${token("unsubscribe", contact, "0", "0")}`
			);
			const stop = page.getByRole("button", { name: "Unsubscribe" });
			await stop.waitFor();
			await shot("5-unsubscribe");
			await stop.click();
			await page.getByText("You are unsubscribed").waitFor();
			await shot("6-unsubscribed");
		},
	},
	{
		as: "root",
		// The emptied headline is refused.
		name: "admin",
		play: async ({ open, page, shot }) => {
			const idOf = (headline) =>
				mongoJson(
					`JSON.stringify(String(db.deals.findOne({ headline: ${JSON.stringify(headline)} })._id))`
				);
			await open("/admin/deals?status=draft");
			await shot("1-drafts", { fullPage: true });
			await open(
				`/admin/deals/${idOf("20% off every lamp until the week ends")}`
			);
			await shot("2-proposal", { fullPage: true });
			const save = page.getByRole("button", { name: "Save deal" });
			await page.locator("#deal-headline").fill("");
			await page.locator("#deal-discountPercent").fill("300");
			await save.click();
			await shot("3-refused", { fullPage: true });
			await page.getByRole("button", { name: "Undo changes" }).click();
			await page.locator("#deal-status").selectOption("published");
			await save.click();
			await page.getByText("Deal saved").waitFor();
			await shot("4-published");
			await open(`/admin/deals/${idOf("Offer number 2 on the lamps")}`);
			await page.getByRole("button", { name: "Reject to draft" }).click();
			await page.getByText("Rejected to draft").first().waitFor();
			await shot("5-rejected");
			await open("/admin/deals?status=draft");
			await page
				.getByRole("checkbox", { name: ROW_BOX })
				.first()
				// The box's own label lies over it and takes the click.
				.click({ force: true });
			await shot("6-picked");
			await page
				.getByRole("button", { exact: true, name: "Publish" })
				.first()
				.click();
			await page.getByText("Published: 1 deal").waitFor();
			await shot("7-bulk-published", { fullPage: true });
			await open("/admin/campaigns");
			await shot("8-campaigns", { fullPage: true });
		},
	},
	{
		as: "ada",
		name: "after-review",
		play: async ({ open, page, shot }) => {
			await open("/deals/submit");
			await page.getByRole("heading", { name: "Your proposals" }).waitFor();
			await shot("1-my-proposals", { fullPage: true });
			await open("/deals/lantern-week");
			await page
				.getByText("20% off every lamp until the week ends")
				.first()
				.waitFor();
			await shot("2-live", { fullPage: true });
		},
	},
	{
		name: "prices",
		play: async ({ open, page, shot }) => {
			await open("/pricing");
			await shot("1-pricing", { fullPage: true });
			await page.getByRole("button", { exact: true, name: "Monthly" }).click();
			await shot("2-pricing-monthly", { fullPage: true });
			await open("/advertise");
			await shot("3-advertise", { fullPage: true });
			await page.getByLabel("Kind of entry").selectOption("skill");
			await page.getByText("Sold out").first().waitFor();
			await shot("4-advertise-sold-out", { fullPage: true });
		},
	},
	{
		as: "ada",
		name: "prices-member",
		play: async ({ open, shot }) => {
			await open("/pricing");
			await shot("pricing-signed-in", { fullPage: true });
		},
	},
];

/**
 * The pages scroll inside the window, so a whole picture needs a tall window.
 */
function looking(scene) {
	return {
		...scene,
		play: (tools) => {
			const { page, shot } = tools;
			return scene.play({
				...tools,
				shot: async (name, options) => {
					const size = page.viewportSize();
					if (options?.fullPage) {
						const more = await page.evaluate(() =>
							Math.max(
								0,
								...[...document.querySelectorAll("*")]
									.filter((one) =>
										["auto", "scroll"].includes(getComputedStyle(one).overflowY)
									)
									.map((one) => one.scrollHeight - one.clientHeight)
							)
						);
						await page.setViewportSize({
							height: Math.min(size.height + more, 6000),
							width: size.width,
						});
					}
					await shot(name, options);
					await page.setViewportSize(size);
				},
			});
		},
	};
}

export const scenes = played.map(looking);
