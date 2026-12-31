import { beforeEach, describe, expect, it } from "bun:test";
import {
	backfillImages,
	callAdmin,
	ingestAllDiscordChannels,
	ingestGithubStars,
	ingestTelegramPosts,
	resetMocks,
	runDiscordImport,
	runGithubImport,
	runJob,
	runTelegramImport,
	scraperCalls,
} from "./admin-mutations-route-check.harness.ts";
import {
	authApi,
	authOperations,
	ScrapeJob,
	Sponsorship,
} from "./admin-mutations-route-check.models.ts";
import {
	ID_JOB_ONE,
	isRecord,
	responseDocument,
	responseDocuments,
	state,
	stringField,
} from "./admin-mutations-route-check.store.ts";

beforeEach(resetMocks);

describe("admin API mutation workflows", () => {
	it("creates, unbans, and deletes users through the Better Auth boundary", async () => {
		const invalidCreate = await callAdmin("admin", "/users", "POST", {
			email: "invalid-user@example.test",
			name: "Invalid User",
			password: "short",
		});
		expect(invalidCreate.status).toBe(400);
		expect(authApi.createUser).not.toHaveBeenCalled();

		const created = await callAdmin("admin", "/users", "POST", {
			email: "created-user@example.test",
			name: "Created User",
			password: "long-enough-password",
			role: "editor",
		});
		expect(created.status).toBe(201);
		const createBody = await responseDocument(created);
		if (!isRecord(createBody.user)) {
			throw new Error("Expected the create-user response to contain a user.");
		}
		const createdUserId = stringField(createBody.user, "_id");
		expect(
			state.users.find((user) => user._id === createdUserId)
		).toMatchObject({
			email: "created-user@example.test",
			name: "Created User",
			role: "editor",
		});
		expect(authOperations[0]).toMatchObject({
			method: "createUser",
			requestMarker: "forwarded",
		});

		const listedUsers = await callAdmin("admin", "/users", "GET");
		expect(listedUsers.status).toBe(200);
		const listed = await responseDocuments(listedUsers);
		expect(listed).toHaveLength(3);
		// The page names an account by `id` in every action.
		expect(listed.map((user) => user.id)).toEqual(
			listed.map((user) => user._id)
		);

		const firstUser = state.users.find((user) => user._id === "user-1");
		const secondUser = state.users.find((user) => user._id === "user-2");
		if (!(firstUser && secondUser)) {
			throw new Error(
				"Expected seeded users before running bulk user actions."
			);
		}
		firstUser.banned = true;
		secondUser.banned = true;
		const bulkUnban = await callAdmin("admin", "/users/bulk-unban", "POST", {
			ids: ["user-2"],
		});
		expect(bulkUnban.status).toBe(200);
		expect(firstUser.banned).toBe(true);
		expect(secondUser.banned).toBe(false);
		expect(state.audit).toContainEqual(
			expect.objectContaining({ action: "user.unban", targetId: "user-2" })
		);

		const singleDelete = await callAdmin(
			"admin",
			`/users/${createdUserId}`,
			"DELETE"
		);
		expect(singleDelete.status).toBe(200);
		expect(state.users.some((user) => user._id === createdUserId)).toBe(false);
		expect(state.audit).toContainEqual(
			expect.objectContaining({
				action: "user.delete",
				targetId: createdUserId,
			})
		);

		const invalidBulkDelete = await callAdmin(
			"admin",
			"/users/bulk-delete",
			"POST",
			{ ids: ["user-2", 7] }
		);
		expect(invalidBulkDelete.status).toBe(400);
		expect(state.users.some((user) => user._id === "user-2")).toBe(true);

		const bulkDelete = await callAdmin("admin", "/users/bulk-delete", "POST", {
			ids: ["user-2"],
		});
		expect(bulkDelete.status).toBe(200);
		expect(state.users.some((user) => user._id === "user-2")).toBe(false);
		expect(state.users.some((user) => user._id === "user-1")).toBe(true);
		expect(state.audit).toContainEqual(
			expect.objectContaining({ action: "user.delete", targetId: "user-2" })
		);
	});

	it("approves and cancels only selected sponsorships", async () => {
		const denied = await callAdmin(
			"editor",
			"/sponsorships/bulk-approve",
			"POST",
			{ ids: ["sponsor-one"] }
		);
		expect(denied.status).toBe(403);
		expect(Sponsorship.updateMany).not.toHaveBeenCalled();

		const approved = await callAdmin(
			"admin",
			"/sponsorships/bulk-approve",
			"POST",
			{ ids: ["sponsor-one"] }
		);
		expect(approved.status).toBe(200);
		expect(
			state.sponsorships.find((item) => item._id === "sponsor-one")?.status
		).toBe("active");
		expect(
			state.sponsorships.find((item) => item._id === "sponsor-two")?.status
		).toBe("pending");

		// Nobody paid for the second one, so it has no end and can not run.
		const unpaid = await callAdmin(
			"admin",
			"/sponsorships/bulk-approve",
			"POST",
			{ ids: ["sponsor-one", "sponsor-two"] }
		);
		expect(unpaid.status).toBe(409);
		expect((await responseDocument(unpaid)).error).toContain(
			"1 of 2 sponsorships have no paid time left"
		);
		expect(
			state.sponsorships.find((item) => item._id === "sponsor-two")?.status
		).toBe("pending");

		const invalid = await callAdmin(
			"admin",
			"/sponsorships/bulk-cancel",
			"POST",
			{ ids: [null] }
		);
		expect(invalid.status).toBe(400);
		expect(
			state.sponsorships.find((item) => item._id === "sponsor-two")?.status
		).toBe("pending");

		const canceled = await callAdmin(
			"admin",
			"/sponsorships/bulk-cancel",
			"POST",
			{ ids: ["sponsor-two"] }
		);
		expect(canceled.status).toBe(200);
		expect(
			state.sponsorships.find((item) => item._id === "sponsor-two")?.status
		).toBe("canceled");
	});

	it("reports scrape state, polls jobs, and runs the GitHub test import", async () => {
		state.rawSources.push(
			{
				kind: "github",
				processed: true,
				url: "https://github.example.test/done",
			},
			{
				kind: "github",
				processed: false,
				url: "https://github.example.test/next",
			}
		);

		const scrapeStatus = await callAdmin("admin", "/scrape/status", "GET");
		expect(scrapeStatus.status).toBe(200);
		expect(await responseDocument(scrapeStatus)).toMatchObject({
			pipeline: { ingested: 4, waitingTriage: 1, waitingNews: 1 },
			rawSources: { github: { processed: 1, unprocessed: 1 } },
			candidates: { pending: 2 },
			entries: { draft: 5, published: 2 },
			news: { draft: 2 },
			recentJobs: [
				expect.objectContaining({ _id: ID_JOB_ONE, sourceKind: "github" }),
			],
		});
		const imageStats = await callAdmin(
			"admin",
			"/scrape/image-backfill/stats",
			"GET"
		);
		expect(imageStats.status).toBe(200);
		expect(await responseDocument(imageStats)).toEqual({
			total: 7,
			missingOg: 7,
			missingShot: 7,
		});

		const existingJob = await callAdmin("admin", `/jobs/${ID_JOB_ONE}`, "GET");
		expect(existingJob.status).toBe(200);
		expect(await responseDocument(existingJob)).toMatchObject({
			_id: ID_JOB_ONE,
			status: "completed",
		});
		const jobLookupCount = ScrapeJob.findById.mock.calls.length;
		const missingJob = await callAdmin(
			"admin",
			"/jobs/not-an-object-id",
			"GET"
		);
		expect(missingJob.status).toBe(404);
		expect(ScrapeJob.findById).toHaveBeenCalledTimes(jobLookupCount);

		const noStars = await callAdmin("admin", "/scrape/github-test");
		expect(noStars.status).toBe(404);
		expect(ScrapeJob.create).not.toHaveBeenCalled();

		state.discoveredGithub.push({
			url: "https://github.example.test/route-test",
			rawText: "A GitHub discovery result.",
		});
		const testImport = await callAdmin("admin", "/scrape/github-test");
		expect(testImport.status).toBe(200);
		const result = await responseDocument(testImport);
		const testJobId = stringField(result, "jobId");
		expect(result.candidate).toBeNull();
		expect(result.job).toMatchObject({
			_id: testJobId,
			status: "completed",
			sourceKind: "github",
		});
		expect(state.rawSources).toContainEqual(
			expect.objectContaining({
				kind: "github",
				ref: testJobId,
				url: "https://github.example.test/route-test",
				processed: false,
			})
		);
		expect(runJob).toHaveBeenCalledWith(testJobId);
	});

	it("queues scrape imports, validates public URLs, runs triggers, and purges precisely", async () => {
		const denied = await callAdmin("editor", "/scrape/github-import", "POST", {
			count: 2,
		});
		expect(denied.status).toBe(403);
		expect(ScrapeJob.create).not.toHaveBeenCalled();

		const invalidImport = await callAdmin(
			"admin",
			"/scrape/github-import",
			"POST",
			{ count: 0 }
		);
		expect(invalidImport.status).toBe(400);
		expect(ScrapeJob.create).not.toHaveBeenCalled();

		for (const route of [
			{ kind: "github", path: "/scrape/github-import", run: runGithubImport },
			{
				kind: "discord",
				path: "/scrape/discord-import",
				run: runDiscordImport,
			},
			{
				kind: "telegram",
				path: "/scrape/telegram-import",
				run: runTelegramImport,
			},
		]) {
			const response = await callAdmin("admin", route.path, "POST", {
				count: 3,
			});
			expect(response.status).toBe(200);
			const result = await responseDocument(response);
			const jobId = stringField(result, "jobId");
			expect(state.jobs.find((job) => job._id === jobId)).toMatchObject({
				status: "queued",
				sourceKind: route.kind,
				inputSize: 3,
			});
			expect(route.run).toHaveBeenCalledWith(jobId, 3);
		}

		const componentSourceCount = state.rawSources.length;
		const blockedLibrary = await callAdmin(
			"admin",
			"/scrape/component-library",
			"POST",
			{
				name: "Unsafe Library",
				componentsUrl: "https://private.example.test/components",
			}
		);
		expect(blockedLibrary.status).toBe(400);
		expect(state.rawSources).toHaveLength(componentSourceCount);

		const queuedLibrary = await callAdmin(
			"admin",
			"/scrape/component-library",
			"POST",
			{
				name: "Safe Library",
				componentsUrl: "https://ui.example.test/components",
				homepageUrl: "https://ui.example.test",
			}
		);
		expect(queuedLibrary.status).toBe(200);
		const libraryJob = await responseDocument(queuedLibrary);
		const libraryJobId = stringField(libraryJob, "jobId");
		expect(state.jobs.find((job) => job._id === libraryJobId)).toMatchObject({
			status: "queued",
			sourceKind: "component-library",
		});
		expect(state.rawSources.at(-1)).toMatchObject({
			kind: "component-library",
			url: "https://ui.example.test/components",
			processed: false,
		});
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(scraperCalls).toContain("runComponentLibraryImport");

		const githubTrigger = await callAdmin("admin", "/scrape/github-trigger");
		expect(githubTrigger.status).toBe(200);
		expect(await githubTrigger.json()).toEqual({
			jobId: "claimed-github",
			total: 2,
			newUrls: 1,
		});
		expect(ingestGithubStars).toHaveBeenCalledTimes(1);

		const discordTrigger = await callAdmin("admin", "/scrape/discord-trigger");
		expect(discordTrigger.status).toBe(200);
		expect(await discordTrigger.json()).toEqual({ jobId: "claimed-discord" });
		expect(ingestAllDiscordChannels).toHaveBeenCalledTimes(1);
		const telegramTrigger = await callAdmin(
			"admin",
			"/scrape/telegram-trigger"
		);
		expect(telegramTrigger.status).toBe(200);
		expect(await telegramTrigger.json()).toEqual({ jobId: "claimed-telegram" });
		expect(ingestTelegramPosts).toHaveBeenCalledWith();

		const pasted = await callAdmin("admin", "/scrape/text-paste", "POST", {
			text: "Visit https://manual.example.test/a and https://manual.example.test/a then https://manual.example.test/b",
		});
		expect(pasted.status).toBe(200);
		expect(await pasted.json()).toMatchObject({ urlCount: 2, newCount: 2 });
		expect(
			state.rawSources.filter((source) => source.kind === "manual")
		).toHaveLength(2);

		const backfill = await callAdmin(
			"admin",
			"/scrape/image-backfill",
			"POST",
			{
				limit: 4,
			}
		);
		expect(backfill.status).toBe(200);
		expect(await backfill.json()).toEqual({ processed: 4 });
		expect(backfillImages).toHaveBeenCalledWith(4);
		const invalidBackfill = await callAdmin(
			"admin",
			"/scrape/image-backfill",
			"POST",
			{ limit: 0 }
		);
		expect(invalidBackfill.status).toBe(400);
		expect(backfillImages).toHaveBeenCalledTimes(1);

		state.rawSources.splice(0);
		state.rawSources.push(
			{ kind: "github", processed: true, url: "https://github.example.test/a" },
			{
				kind: "github",
				processed: false,
				url: "https://github.example.test/b",
			},
			{
				kind: "telegram",
				processed: true,
				url: "https://telegram.example.test/a",
			}
		);
		const purged = await callAdmin(
			"admin",
			"/scrape/raw-sources/purge",
			"POST",
			{
				kind: "github",
				processed: "true",
			}
		);
		expect(purged.status).toBe(200);
		expect(await purged.json()).toEqual({ ok: true, deleted: 1 });
		expect(state.rawSources).toEqual([
			{
				kind: "github",
				processed: false,
				url: "https://github.example.test/b",
			},
			{
				kind: "telegram",
				processed: true,
				url: "https://telegram.example.test/a",
			},
		]);
	});
});
