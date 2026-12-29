import { afterAll, beforeAll, expect, test } from "bun:test";
import mongoose from "mongoose";
import type { FeedAdvisory } from "./github-advisories.ts";

// The rules the job counts on, on a real database.
const uri = process.env.PUBLIC_WRITE_TEST_MONGO_URL;
process.env.DATABASE_URL = uri
	? `${uri}security_feed_${crypto.randomUUID().replaceAll("-", "")}`
	: "mongodb://127.0.0.1:1/unused";
process.env.BETTER_AUTH_SECRET ??=
	"test-only-secret-long-enough-for-public-fixture";
process.env.BETTER_AUTH_URL ??= "http://localhost:3000";
const { connectMongo, Entry, SecurityAdvisory } = await import(
	"@updatenight/db"
);
const { securityFeedStore: store } = await import("./store.ts");
const integration = uri ? test : test.skip;

const NOW = new Date("2026-12-30T12:00:00.000Z");
const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);

const advisory: FeedAdvisory = {
	cveId: "CVE-2026-1000",
	ghsaId: "GHSA-aaaa-bbbb-cccc",
	packages: [{ affected: "", ecosystem: "npm", fixed: "", name: "editor" }],
	publishedAt: NOW,
	references: [],
	score: 9.8,
	severity: "critical",
	sourceRepo: "https://github.com/acme/editor",
	summary: "",
	title: "Editor runs code",
	updatedAt: NOW,
	withdrawnAt: null,
};

interface Row {
	entries: { slug: string }[];
	exploited: boolean;
	title: string;
}

const stored = () =>
	SecurityAdvisory.findOne({ ghsaId: advisory.ghsaId }).lean<Row | null>();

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

integration("one server at a time has the run", async () => {
	const claims = await Promise.all([1, 2, 3].map(() => store.claim(NOW)));
	const [lease, ...others] = claims.filter((claim) => claim !== null);
	expect(others).toHaveLength(0);
	expect(lease?.cursor).toBeNull();
	const id = lease?.id ?? "";
	expect(await store.saveCursor("someone-else", NOW)).toBe(false);
	expect(await store.saveCursor(id, NOW)).toBe(true);
	await store.release(id, { nextAt: later(180), outcome: "caught-up" });
	expect(await store.claim(later(60))).toBeNull();
	const next = await store.claim(later(180));
	expect(next?.cursor).toEqual(NOW);
	// A server that never came back gives way when its lease ends.
	expect(await store.claim(later(200))).toBeNull();
	expect(await store.claim(later(211))).not.toBeNull();
});

integration("an advisory is stored once and keeps its mark", async () => {
	await store.saveAdvisories([advisory]);
	await store.markExploited(["CVE-2026-1000"]);
	await store.saveAdvisories([{ ...advisory, title: "Editor runs any code" }]);
	expect(await SecurityAdvisory.countDocuments()).toBe(1);
	expect(await stored()).toMatchObject({
		exploited: true,
		title: "Editor runs any code",
	});
	await store.markExploited(["CVE-2026-2000"]);
	expect((await stored())?.exploited).toBe(false);
});

integration("entries come and go with the directory", async () => {
	await store.saveAdvisories([advisory]);
	const entry = await Entry.create({
		homepageUrl: "https://github.com/Acme/Editor",
		kind: "tool",
		name: "Acme Editor",
		slug: "acme-editor",
		status: "published",
	});
	await store.matchEntries(NOW);
	expect((await stored())?.entries).toEqual([
		expect.objectContaining({ slug: "acme-editor" }),
	]);
	await Entry.updateOne({ _id: entry._id }, { $set: { status: "archived" } });
	await store.matchEntries(later(180));
	expect((await stored())?.entries).toEqual([]);
});
