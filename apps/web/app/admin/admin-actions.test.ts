import { describe, expect, it, mock } from "bun:test";
import { fakeServerFetch } from "../../src/testing/fake-server-fetch";
import type { EntryInput } from "./entries/actions";

const api = fakeServerFetch();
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

mock.module("@/src/lib/server-api", () => ({ serverFetch: api.serverFetch }));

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

describe("admin server actions", () => {
	it("routes every entry control to its matching endpoint and payload", async () => {
		api.reset(() => ({ _id: "entry-1" }));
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
		api.respond = () => ({ _id: "entry-1" });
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
		expect(api.methods()).toEqual([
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
		expect(api.body(1)).toEqual({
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
		expect(api.body(2)).toEqual({ name: "Renamed" });
		expect(api.body(4)).toMatchObject({ status: "published" });
		expect(api.body(5)).toEqual({ ids: ["entry-1", "entry-2"] });
		expect(api.body(12)).toEqual({ status: "dismissed" });
	});

	it("normalizes partial entry edits without replacing omitted details", async () => {
		api.reset();
		await entries.updateEntryAction("entry-1", {
			bodyKeyFeatures: "Reliable edits\nSaved arrays",
			categories: "AI, regression",
		});

		expect(api.body(0)).toEqual({
			body: { keyFeatures: ["Reliable edits", "Saved arrays"] },
			categories: ["AI", "regression"],
		});
	});

	it("routes every news control to its matching endpoint and payload", async () => {
		api.reset();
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

		expect(api.methods()).toEqual([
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
		expect(api.body(1)).toEqual(newsItem);
		expect(api.body(2)).toEqual({ title: "Updated" });
		expect(api.body(3)).toEqual({ status: "published" });
		expect(api.body(4)).toEqual({ status: "draft" });
		expect(api.body(7)).toEqual({ ids: ["news-1", "news-2"] });
	});

	it("routes brand create, edit, delete, and bulk actions correctly", async () => {
		api.reset();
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

		expect(api.methods()).toEqual([
			["/api/admin/brands", "GET"],
			["/api/brands", "POST"],
			["/api/admin/brands/brand-1", "PATCH"],
			["/api/admin/brands/brand-1", "DELETE"],
			["/api/admin/brands/bulk-delete", "POST"],
			["/api/admin/brands/bulk-verify", "POST"],
		]);
		expect(api.body(1)).toEqual(brand);
		expect(api.body(4)).toEqual({ ids: ["brand-1", "brand-2"] });
	});

	it("routes claim approvals, event actions, review requests, and sponsorship batches", async () => {
		api.reset();
		await claims.fetchBrandClaimsAction();
		await claims.approveClaimAction("claim-1");
		await claims.rejectClaimAction("claim-2");
		await events.fetchAdminEventsAction();
		api.respond = () => ({ id: "event-1" });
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
		await sponsorships.linkSponsorToolAction("slot-1", "entry-1");

		expect(api.methods()).toEqual([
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
			["/api/admin/sponsorships/slot-1/entry", "PUT"],
		]);
		expect(api.body(4)).toMatchObject({
			title: "Build challenge",
			tags: ["build"],
		});
		expect(api.body(5)).toEqual({ status: "cancelled" });
		expect(api.body(7)).toEqual({ ids: ["request-1", "request-2"] });
		expect(api.body(11)).toEqual({ ids: ["slot-2", "slot-3"] });
		expect(api.body(12)).toEqual({ entryId: "entry-1" });
	});

	it("routes the directory request decisions and shows the API's refusal", async () => {
		const { ApiError } = await import("../../src/lib/api-error");
		const draft = {
			categories: ["Testing"],
			description: "Runs tests.",
			homepageUrl: "https://example.test",
			kind: "tool" as const,
			name: "Example",
			pricing: "free" as const,
			tagline: "Runs tests",
			tags: [],
		};
		const listed = {
			entryId: "entry-9",
			kind: "tool",
			name: "Example",
			slug: "example",
		};
		api.reset((path) =>
			path.endsWith("/approve") ? { ok: true, entry: listed } : { ok: true }
		);
		await requests.fetchToolRequestsAction();
		const approved = await requests.approveToolRequestAction("request-1", {
			draft,
		});
		await requests.rejectToolRequestAction("request-2", "Not a dev tool");
		await requests.reopenToolRequestAction("request-2");
		await requests.saveToolRequestDraftAction("request-3", draft);
		api.respond = () => ({
			ok: true,
			outcome: "done",
			request: { aiReview: { state: "done", verdict: "add" } },
		});
		const rerun = await requests.rerunToolRequestAiAction("request-3");

		expect(api.methods()).toEqual([
			["/api/tool-requests/admin", "GET"],
			["/api/tool-requests/admin/request-1/approve", "POST"],
			["/api/tool-requests/admin/request-2/reject", "POST"],
			["/api/tool-requests/admin/request-2/reopen", "POST"],
			["/api/tool-requests/admin/request-3/draft", "POST"],
			["/api/tool-requests/admin/request-3/ai-review", "POST"],
		]);
		expect(api.body(1)).toEqual({ draft });
		expect(api.body(2)).toEqual({ reason: "Not a dev tool" });
		expect(api.body(4)).toEqual(draft);
		expect(approved).toEqual({ ok: true, entry: listed });
		expect(rerun).toEqual({
			ok: true,
			request: { aiReview: { state: "done", verdict: "add" } },
		});

		api.reset(
			() =>
				new ApiError(409, "/api/tool-requests/admin/request-1/approve", {
					error: "This is already in the directory.",
					entry: listed,
				})
		);
		expect(
			await requests.approveToolRequestAction("request-1", { draft })
		).toEqual({
			ok: false,
			error: "This is already in the directory.",
			duplicate: listed,
		});
		expect(await requests.rejectToolRequestAction("request-1", "No")).toEqual({
			ok: false,
			error: "This is already in the directory.",
		});
		api.reset(() => new ApiError(500, "/api/tool-requests/admin/x/reopen"));
		expect(await requests.reopenToolRequestAction("x")).toEqual({
			ok: false,
			error: "Reopening failed.",
		});
	});

	it("says in the words of the API why an account is not changed", async () => {
		const { ApiError } = await import("../../src/lib/api-error");
		const reason = "A payment for the plan is overdue.";
		api.reset(() => new ApiError(409, "/api/admin/users/x", { error: reason }));
		const kept = { error: reason, ok: false };
		expect(await users.removeUserAction("user-2")).toEqual(kept);
		expect(await users.bulkDeleteUsersAction(["user-2"])).toEqual(kept);
		expect(await users.setRoleAction("user-2", "admin")).toEqual(kept);
		expect(await users.banUserAction("user-2")).toEqual(kept);
		expect(await users.bulkUnbanUsersAction(["user-2"])).toEqual(kept);

		// 0 days would be a ban without an end: nothing is sent.
		api.reset();
		expect((await users.banUserAction("user-2", "spam", 0)).ok).toBe(false);
		expect(api.calls).toHaveLength(0);

		api.reset(() => "not an error");
		expect(await users.removeUserAction("user-2")).toEqual({ ok: true });
	});

	it("routes all user administration and session controls correctly", async () => {
		api.reset();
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
		await users.resetTwoStepAction("user/1", "Lost their phone");

		expect(api.methods()).toEqual([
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
			["/api/admin/two-step/user%2F1/reset", "POST"],
		]);
		expect(api.body(1)).toEqual(user);
		expect(api.body(2)).toEqual({ role: "editor" });
		expect(api.body(3)).toEqual({ reason: "spam", expiresInDays: 7 });
		expect(api.body(9)).toEqual({ ids: ["user-3", "user-4"] });
		expect(api.body(11)).toEqual({ reason: "Lost their phone" });
	});

	it("routes scrape imports, triggers, status, cleanup, text paste, and job polling", async () => {
		api.reset();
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

		expect(api.methods()).toEqual([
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
		expect(api.body(0)).toEqual(libraryInput);
		expect(api.body(2)).toEqual({ count: 10 });
		expect(api.body(9)).toEqual({ limit: 13 });
		expect(api.body(10)).toEqual({ kind: "github", processed: "true" });
		expect(api.body(11)).toEqual({ text: "https://example.test/tool" });
	});

	it("asks the API for older entries and news with the search text", async () => {
		api.reset(() => []);
		await entries.fetchAdminEntries("a&b tool");
		await news.fetchAdminNews("a&b story");
		expect(api.paths()).toEqual([
			"/api/admin/entries?q=a%26b%20tool",
			"/api/admin/news?q=a%26b%20story",
		]);
	});

	it("says in the words of the API why a row was not changed", async () => {
		const { ApiError } = await import("../../src/lib/api-error");
		const error = "Somebody changed this already.";
		api.reset(() => new ApiError(409, "/api/admin/x", { error }));
		for (const result of [
			await entries.updateEntryAction("entry-1", { name: "New" }),
			await entries.publishEntryAction("entry-1"),
			await entries.bulkPublishEntriesAction(["entry-1"]),
			await entries.hardDeleteEntryAction("entry-1"),
			await entries.bulkHardDeleteEntriesAction(["entry-1"]),
			await claims.approveClaimAction("claim-1"),
			await claims.rejectClaimAction("claim-1"),
		]) {
			expect(result).toEqual({ error, ok: false });
		}
	});

	it("turns action failures into the user-facing failure results", async () => {
		api.reset();
		api.respond = () => new Error("API error 500");
		expect(await entries.createEntryAction(validEntry)).toEqual({
			error: "Unknown error creating entry",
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
