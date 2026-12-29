import { afterAll, beforeAll, expect, test } from "bun:test";
import mongoose from "mongoose";

// The rules the job counts on, and the admin page's numbers, on a real
// database.
const uri = process.env.PUBLIC_WRITE_TEST_MONGO_URL;
process.env.DATABASE_URL = uri
	? `${uri}domain_rating_${crypto.randomUUID().replaceAll("-", "")}`
	: "mongodb://127.0.0.1:1/unused";
process.env.BETTER_AUTH_SECRET ??=
	"test-only-secret-long-enough-for-public-fixture";
process.env.BETTER_AUTH_URL ??= "http://localhost:3000";
const { connectMongo } = await import("@updatenight/db");
const { domainRatingOverview, ratingStore } = await import("./store.ts");
const integration = uri ? test : test.skip;

const DOMAIN = "example.com";
const NOW = new Date("2026-12-12T04:00:00.000Z");
const rating = (score: number) => ({
	asOf: "2026-12-01",
	rank: 5,
	referringDomains: 7,
	score,
});

beforeAll(async () => {
	if (uri) {
		await connectMongo();
	}
});

afterAll(async () => {
	if (uri) {
		await mongoose.connection.dropDatabase();
		await mongoose.disconnect();
	}
});

integration("the day's request and score are taken once", async () => {
	const day = "2026-12-10";
	const claims = await Promise.all(
		[1, 2, 3].map(() => ratingStore.claimCheck(DOMAIN, day, NOW, false))
	);
	expect(claims.filter(Boolean)).toHaveLength(1);
	expect(await ratingStore.claimCheck(DOMAIN, day, NOW, true)).toBe(true);
	const added = await Promise.all(
		[3, 9].map((score) => ratingStore.addScore(DOMAIN, day, rating(score)))
	);
	expect(added.filter(Boolean)).toHaveLength(1);
	await ratingStore.endCheck(DOMAIN, day, "stored");
});

integration(
	"the email about a high is taken once, until given back",
	async () => {
		const domain = "mail.example";
		const day = "2026-12-11";
		await ratingStore.addScore(domain, day, rating(4));
		expect(await ratingStore.highBefore(domain, day)).toBeNull();
		expect(await ratingStore.highBefore(domain, "2026-12-12")).toBe(4);
		expect(await ratingStore.claimHighMail(domain, day, NOW)).toBe(true);
		expect(await ratingStore.claimHighMail(domain, day, NOW)).toBe(false);
		await ratingStore.releaseHighMail(domain, day);
		expect(await ratingStore.claimHighMail(domain, day, NOW)).toBe(true);
	}
);

integration(
	"the overview gives the history, the high and the last check",
	async () => {
		const domain = "overview.example";
		const source = { SITE_URL: `https://app.${domain}` };
		expect(await domainRatingOverview(source)).toMatchObject({
			configured: false,
			current: null,
			domain,
			high: null,
			history: [],
			lastCheck: null,
		});
		await ratingStore.addScore(domain, "2026-12-08", rating(4));
		await ratingStore.addScore(domain, "2026-12-09", rating(4));
		await ratingStore.addScore(domain, "2026-12-10", rating(3.5));
		await ratingStore.claimCheck(domain, "2026-12-11", NOW, false);
		await ratingStore.endCheck(domain, "2026-12-11", "rate_limited");
		await ratingStore.claimCheck(domain, "2026-12-12", NOW, false);
		expect(
			await domainRatingOverview({
				...source,
				OPEN_PAGE_RANK_API_KEY: "test-key",
			})
		).toMatchObject({
			configured: true,
			current: { asOf: "2026-12-01", day: "2026-12-10", score: 3.5 },
			high: { day: "2026-12-08", score: 4 },
			history: [
				{ day: "2026-12-08", score: 4 },
				{ day: "2026-12-09", score: 4 },
				{ day: "2026-12-10", score: 3.5 },
			],
			lastCheck: { day: "2026-12-11", outcome: "rate_limited" },
			mailOn: false,
		});
	}
);
