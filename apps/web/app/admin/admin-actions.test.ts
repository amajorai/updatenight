import { describe, expect, it, mock } from "bun:test";
import type { EntryInput } from "./entries/actions";

interface FetchCall {
	init?: RequestInit;
	path: string;
}

const calls: FetchCall[] = [];
let responseValue: unknown = {};
let rejectedError: Error | undefined;
const validEntry = {
	bodyGettingStarted: "Start here",
	bodyKeyFeatures: "Features",
	bodyLimitations: "Limitations",
	bodyOverview: "Overview",
	bodyUseCases: "Use case",
	categories: "AI",
	description: "Entry description",
	docsUrl: "https://example.test/docs",
	featured: false,
	homepageUrl: "https://example.test",
	installSnippet: "bun add example",
	kind: "tool",
	name: "Example",
	pricing: "free",
	repoUrl: "https://example.test/repo",
	slug: "example",
	status: "draft",
	tagline: "Example tool",
	tags: "ai",
} satisfies EntryInput;

const serverFetch = mock((path: string, init?: RequestInit) => {
	calls.push({ path, init });
	if (rejectedError) {
		throw rejectedError;
	}
	return responseValue;
});

mock.module("@/src/lib/server-api", () => ({ serverFetch }));

const [
	entries,
	news,
	brands,
	claims,
	events,
	requests,
	sponsorships,
	users,
	scrape,
] = await Promise.all([
	import("./entries/actions.ts"),
	import("./news/actions.ts"),
	import("./brands/actions.ts"),
	import("./brand-claims/actions.ts"),
	import("./events/actions.ts"),
	import("./requests/actions.ts"),
	import("./sponsorships/actions.ts"),
	import("./users/actions.ts"),
	import("./scrape/actions.ts"),
]);

function resetFetch(response: unknown = {}) {
	calls.length = 0;
	responseValue = response;
	rejectedError = undefined;
	serverFetch.mockClear();
}

function requestMethods() {
	return calls.map(({ path, init }) => [path, init?.method ?? "GET"]);
}

function requestBody(index: number): unknown {
	const body = calls[index]?.init?.body;
	return typeof body === "string" ? JSON.parse(body) : undefined;
}

describe("admin server actions", () => {
	it("routes every entry control to its matching endpoint and payload", async () => {
		resetFetch({ _id: "entry-1" });
		const entry = {
			bodyGettingStarted: "start",
			bodyKeyFeatures: "features",
			bodyLimitations: "limits",
			bodyOverview: "overview",
			bodyUseCases: "uses",
			categories: "AI, Design",
			description: "Description",
			docsUrl: "https://example.test/docs",
			featured: true,
			homepageUrl: "https://example.test",
			installSnippet: "bun add example",
			kind: "tool",
			name: "Example",
			pricing: "free",
			repoUrl: "https://example.test/repo",
			slug: "example",
			status: "draft",
			tagline: "An example tool",
			tags: "ai, build",
		};
		responseValue = { _id: "entry-1" };
		await entries.fetchAdminEntries();
		const created = await entries.createEntryAction(entry);
		await entries.updateEntryAction("entry-1", { name: "Renamed" });
		await entries.archiveEntryAction("entry-1");
		await entries.publishEntryAction("entry-1");
		await entries.bulkPublishEntriesAction(["entry-1", "entry-2"]);
		await entries.bulkArchiveEntriesAction(["entry-1", "entry-2"]);
		await entries.hardDeleteEntryAction("entry-1");
		await entries.bulkHardDeleteEntriesAction(["entry-1", "entry-2"]);
		await entries.processEntryAction("entry-1");
		await entries.bulkProcessEntriesAction(["entry-1", "entry-2"]);
		await entries.fetchEntryUpdateRequestsAction("entry-1");
		await entries.resolveUpdateRequestAction("request-1", "dismissed");

		expect(created).toEqual({ ok: true, id: "entry-1" });
		expect(requestMethods()).toEqual([
			["/api/admin/entries", "GET"],
			["/api/admin/entries", "POST"],
			["/api/admin/entries/entry-1", "PATCH"],
			["/api/admin/entries/entry-1", "DELETE"],
			["/api/admin/entries/entry-1", "PATCH"],
			["/api/admin/entries/bulk-publish", "POST"],
			["/api/admin/entries/bulk-archive", "POST"],
			["/api/admin/entries/entry-1/hard", "DELETE"],
			["/api/admin/entries/bulk-hard-delete", "POST"],
			["/api/admin/entries/entry-1/process", "POST"],
			["/api/admin/entries/bulk-process", "POST"],
			["/api/admin/entries/entry-1/update-requests", "GET"],
			["/api/admin/entries/_/update-requests/request-1", "PATCH"],
		]);
		const {
			bodyGettingStarted,
			bodyKeyFeatures,
			bodyLimitations,
			bodyOverview,
			bodyUseCases,
			...entryFields
		} = entry;
		expect(requestBody(1)).toEqual({
			...entryFields,
			body: {
				gettingStarted: bodyGettingStarted,
				keyFeatures: [bodyKeyFeatures],
				limitations: bodyLimitations,
				overview: bodyOverview,
				useCases: bodyUseCases,
			},
			categories: ["AI", "Design"],
			tags: ["ai", "build"],
		});
		expect(requestBody(2)).toEqual({ name: "Renamed" });
		expect(requestBody(4)).toMatchObject({ status: "published" });
		expect(requestBody(5)).toEqual({ ids: ["entry-1", "entry-2"] });
		expect(requestBody(12)).toEqual({ status: "dismissed" });
	});

	it("normalizes partial entry edits without replacing omitted details", async () => {
		resetFetch();
		await entries.updateEntryAction("entry-1", {
			bodyKeyFeatures: "Reliable edits\nSaved arrays",
			categories: "AI, regression",
		});

		expect(requestBody(0)).toEqual({
			body: { keyFeatures: ["Reliable edits", "Saved arrays"] },
			categories: ["AI", "regression"],
		});
	});

	it("routes every news control to its matching endpoint and payload", async () => {
		resetFetch();
		const newsItem = {
			postedAt: "2030-01-01T00:00:00.000Z",
			sourceName: "Source",
			sourceUrl: "https://example.test/story",
			status: "draft",
			summary: "Summary",
			title: "Headline",
			topics: "AI, tools",
		};
		await news.fetchAdminNews();
		await news.createNewsAction(newsItem);
		await news.updateNewsAction("news-1", { title: "Updated" });
		await news.publishNewsAction("news-1");
		await news.unpublishNewsAction("news-1");
		await news.deleteNewsAction("news-1");
		await news.bulkDeleteNewsAction(["news-1", "news-2"]);
		await news.bulkPublishNewsAction(["news-1", "news-2"]);
		await news.processNewsAction("news-1");
		await news.bulkProcessNewsAction(["news-1", "news-2"]);

		expect(requestMethods()).toEqual([
			["/api/admin/news", "GET"],
			["/api/admin/news", "POST"],
			["/api/admin/news/news-1", "PATCH"],
			["/api/admin/news/news-1", "PATCH"],
			["/api/admin/news/news-1", "PATCH"],
			["/api/admin/news/news-1", "DELETE"],
			["/api/admin/news/bulk-delete", "POST"],
			["/api/admin/news/bulk-publish", "POST"],
			["/api/admin/news/news-1/process", "POST"],
			["/api/admin/news/bulk-process", "POST"],
		]);
		expect(requestBody(1)).toEqual(newsItem);
		expect(requestBody(2)).toEqual({ title: "Updated" });
		expect(requestBody(3)).toEqual({ status: "published" });
		expect(requestBody(4)).toEqual({ status: "draft" });
		expect(requestBody(7)).toEqual({ ids: ["news-1", "news-2"] });
	});

	it("routes brand create, edit, delete, and bulk actions correctly", async () => {
		resetFetch();
		const brand = {
			description: "Tools for teams",
			name: "Example",
			slug: "example",
			verified: true,
			website: "https://example.test",
		};
		await brands.fetchAdminBrandsAction();
		await brands.createBrandAction(brand);
		await brands.updateBrandAction("brand-1", { verified: true });
		await brands.deleteBrandAction("brand-1");
		await brands.bulkDeleteBrandsAction(["brand-1", "brand-2"]);
		await brands.bulkVerifyBrandsAction(["brand-1", "brand-2"]);

		expect(requestMethods()).toEqual([
			["/api/admin/brands", "GET"],
			["/api/brands", "POST"],
			["/api/admin/brands/brand-1", "PATCH"],
			["/api/admin/brands/brand-1", "DELETE"],
			["/api/admin/brands/bulk-delete", "POST"],
			["/api/admin/brands/bulk-verify", "POST"],
		]);
		expect(requestBody(1)).toEqual(brand);
		expect(requestBody(4)).toEqual({ ids: ["brand-1", "brand-2"] });
	});

	it("routes claim approvals, event actions, review requests, and sponsorship batches", async () => {
		resetFetch();
		await claims.fetchBrandClaimsAction();
		await claims.approveClaimAction("claim-1");
		await claims.rejectClaimAction("claim-2");
		await events.fetchAdminEventsAction();
		responseValue = { id: "event-1" };
		await events.createAdminEventAction({
			description: "A challenge",
			endsAt: "2030-02-01T18:00:00Z",
			location: "Online",
			mode: "online",
			prize: "",
			startsAt: "2030-02-01T10:00:00Z",
			tags: ["build"],
			title: "Build challenge",
			type: "challenge",
		});
		await events.updateAdminEventAction("event-1", { status: "cancelled" });
		await requests.markToolRequestReviewedAction("request-1");
		await requests.bulkMarkReviewedAction(["request-1", "request-2"]);
		await requests.bulkDeleteRequestsAction(["request-3"]);
		await sponsorships.fetchAdminSponsorshipsAction();
		await sponsorships.bulkApproveSponsorshipsAction(["slot-1"]);
		await sponsorships.bulkCancelSponsorshipsAction(["slot-2", "slot-3"]);

		expect(requestMethods()).toEqual([
			["/api/admin/brand-claims", "GET"],
			["/api/admin/brand-claims/claim-1/approve", "POST"],
			["/api/admin/brand-claims/claim-2/reject", "POST"],
			["/api/admin/events", "GET"],
			["/api/admin/events", "POST"],
			["/api/admin/events/event-1", "PATCH"],
			["/api/tool-requests/admin/request-1/reviewed", "POST"],
			["/api/tool-requests/admin/bulk-reviewed", "POST"],
			["/api/tool-requests/admin/bulk-delete", "POST"],
			["/api/admin/sponsorships", "GET"],
			["/api/admin/sponsorships/bulk-approve", "POST"],
			["/api/admin/sponsorships/bulk-cancel", "POST"],
		]);
		expect(requestBody(4)).toMatchObject({
			title: "Build challenge",
			tags: ["build"],
		});
		expect(requestBody(5)).toEqual({ status: "cancelled" });
		expect(requestBody(7)).toEqual({ ids: ["request-1", "request-2"] });
		expect(requestBody(11)).toEqual({ ids: ["slot-2", "slot-3"] });
	});

	it("routes all user administration and session controls correctly", async () => {
		resetFetch();
		const user = {
			email: "builder@example.test",
			name: "Builder",
			password: "valid-test-password",
			role: "user",
		};
		await users.fetchUsersAction("a+b@example.test");
		await users.createUserAction(
			user.email,
			user.password,
			user.name,
			user.role
		);
		await users.setRoleAction("user-1", "editor");
		await users.banUserAction("user-1", "spam", 7);
		await users.unbanUserAction("user-1");
		await users.revokeAllSessionsAction("user-1");
		await users.removeUserAction("user-2");
		await users.listSessionsAction("user-1");
		await users.revokeSessionAction("session-token-1");
		await users.bulkDeleteUsersAction(["user-3", "user-4"]);
		await users.bulkUnbanUsersAction(["user-5", "user-6"]);

		expect(requestMethods()).toEqual([
			["/api/admin/users?q=a%2Bb%40example.test", "GET"],
			["/api/admin/users", "POST"],
			["/api/admin/users/user-1/role", "PATCH"],
			["/api/admin/users/user-1/ban", "POST"],
			["/api/admin/users/user-1/unban", "POST"],
			["/api/admin/users/user-1/revoke-sessions", "POST"],
			["/api/admin/users/user-2", "DELETE"],
			["/api/admin/users/user-1/sessions", "GET"],
			["/api/admin/users/_/sessions/session-token-1", "DELETE"],
			["/api/admin/users/bulk-delete", "POST"],
			["/api/admin/users/bulk-unban", "POST"],
		]);
		expect(requestBody(1)).toEqual(user);
		expect(requestBody(2)).toEqual({ role: "editor" });
		expect(requestBody(3)).toEqual({ reason: "spam", expiresInDays: 7 });
		expect(requestBody(9)).toEqual({ ids: ["user-3", "user-4"] });
	});

	it("routes scrape imports, triggers, status, cleanup, text paste, and job polling", async () => {
		resetFetch();
		const libraryInput = {
			componentsUrl: "https://ui.example.test/components",
			name: "Example UI",
		};
		await scrape.importComponentLibrary(libraryInput);
		await scrape.fetchScrapeStatus();
		await scrape.importGithubStars(10);
		await scrape.triggerGithubScrape();
		await scrape.importDiscord(11);
		await scrape.triggerDiscordScrape();
		await scrape.importTelegram(12);
		await scrape.triggerTelegramScrape();
		await scrape.fetchImageBackfillStats();
		await scrape.runImageBackfill(13);
		await scrape.purgeRawSources("github", "true");
		await scrape.submitTextPaste("https://example.test/tool");
		await scrape.getJobStatus("job-1");

		expect(requestMethods()).toEqual([
			["/api/admin/scrape/component-library", "POST"],
			["/api/admin/scrape/status", "GET"],
			["/api/admin/scrape/github-import", "POST"],
			["/api/admin/scrape/github-trigger", "POST"],
			["/api/admin/scrape/discord-import", "POST"],
			["/api/admin/scrape/discord-trigger", "POST"],
			["/api/admin/scrape/telegram-import", "POST"],
			["/api/admin/scrape/telegram-trigger", "POST"],
			["/api/admin/scrape/image-backfill/stats", "GET"],
			["/api/admin/scrape/image-backfill", "POST"],
			["/api/admin/scrape/raw-sources/purge", "POST"],
			["/api/admin/scrape/text-paste", "POST"],
			["/api/admin/jobs/job-1", "GET"],
		]);
		expect(requestBody(0)).toEqual(libraryInput);
		expect(requestBody(2)).toEqual({ count: 10 });
		expect(requestBody(9)).toEqual({ limit: 13 });
		expect(requestBody(10)).toEqual({ kind: "github", processed: "true" });
		expect(requestBody(11)).toEqual({ text: "https://example.test/tool" });
	});

	it("turns action failures into the user-facing failure results", async () => {
		resetFetch();
		rejectedError = new Error("API error 500");
		expect(await entries.createEntryAction(validEntry)).toEqual({
			error: "API error 500",
			ok: false,
		});
		expect(await entries.fetchAdminEntries()).toEqual([]);
		expect(await news.fetchAdminNews()).toEqual([]);
		expect(await brands.fetchAdminBrandsAction()).toEqual([]);
		expect(await claims.fetchBrandClaimsAction()).toEqual([]);
		expect(await events.fetchAdminEventsAction()).toEqual([]);
		expect(await users.fetchUsersAction()).toEqual([]);
		expect(await scrape.getJobStatus("missing-job")).toBeNull();
	});
});
