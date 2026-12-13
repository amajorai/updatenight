import { afterAll, beforeAll, beforeEach, expect, mock } from "bun:test";
import {
	NEWSLETTER_PUBLIC_ENV,
	newsletterPublicEnabled,
} from "@updatenight/config/newsletter";
import {
	account,
	clearTestDb,
	closeTestDb,
	integration,
	NewsletterIssue,
	NOW,
	openTestDb,
	paidPlan,
	sentIssue,
} from "./readers.fixtures.ts";

// These tests cover the daily digest as it works once a paid plan sells it
// (DAILY_DIGEST_SOLD). Bun runs each test file on its own (--isolate).
mock.module("@updatenight/config/newsletter", () => ({
	NEWSLETTER_PUBLIC_ENV,
	newsletterPublicEnabled,
	DAILY_DIGEST_SOLD: true,
}));

// Loaded after the fixtures, which point the database at the test one.
const { listPublicIssues, publicIssue } = await import("./archive.ts");

beforeAll(openTestDb, 30_000);
afterAll(closeTestDb);
beforeEach(clearTestDb);

integration("lists sent issues only, newest first, page by page", async () => {
	const newest = await sentIssue();
	const middle = await sentIssue({ kind: "daily" });
	const oldest = await sentIssue();
	await sentIssue({ status: "draft" });
	await sentIssue({ status: "skipped" });
	await sentIssue({ status: "halted" });
	const first = await listPublicIssues({ limit: 2 });
	expect(first.issues.map((issue) => issue.id)).toEqual([newest, middle]);
	expect(first.nextBefore).not.toBeNull();
	const second = await listPublicIssues({
		limit: 2,
		before: new Date(first.nextBefore ?? ""),
	});
	expect(second.issues.map((issue) => issue.id)).toEqual([oldest]);
	expect(second.nextBefore).toBeNull();
	const weekly = await listPublicIssues({ limit: 50, kind: "weekly" });
	expect(weekly.issues.map((issue) => issue.id)).toEqual([newest, oldest]);
	expect(first.issues[0]).toMatchObject({
		kind: "weekly",
		status: "sent",
		preheader: "Tools and news",
	});
});

integration(
	"opens weekly issues to all and daily issues to paid plans only",
	async () => {
		const weeklyId = await sentIssue();
		const dailyId = await sentIssue({ kind: "daily" });
		type Row = { content: { subject: string }; slug: string } | null;
		const weekly = await NewsletterIssue.findById(weeklyId).lean<Row>();
		const daily = await NewsletterIssue.findById(dailyId).lean<Row>();
		const visitorWeekly = await publicIssue(weekly?.slug ?? "", null, NOW);
		expect(visitorWeekly).toMatchObject({
			locked: false,
			content: { subject: weekly?.content.subject },
		});
		expect(await publicIssue(daily?.slug ?? "", null, NOW)).toMatchObject({
			locked: true,
			content: null,
			subject: daily?.content.subject,
		});
		const free = await account();
		expect((await publicIssue(daily?.slug ?? "", free, NOW))?.locked).toBe(
			true
		);
		const paid = await account();
		await paidPlan(paid);
		expect(await publicIssue(daily?.slug ?? "", paid, NOW)).toMatchObject({
			locked: false,
			content: { subject: daily?.content.subject },
		});
	}
);

integration("hides drafts and refuses odd addresses", async () => {
	const draftId = await sentIssue({ status: "draft" });
	const draft = await NewsletterIssue.findById(draftId).lean<{
		slug: string;
	} | null>();
	expect(await publicIssue(draft?.slug ?? "", null, NOW)).toBeNull();
	expect(await publicIssue("weekly-2026-11-01; drop", null, NOW)).toBeNull();
	expect(await publicIssue("../admin", null, NOW)).toBeNull();
});
