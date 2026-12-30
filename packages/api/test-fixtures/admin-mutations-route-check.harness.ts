import { mock } from "bun:test";
import { memoryDatabase } from "@updatenight/db/testing/memory-database";
import { Hono } from "hono";
import { claimImportJob, isJobAlive } from "../../scraper/src/job-life.ts";
import type { AppEnv } from "../src/types.ts";
import {
	AdminMailAddress,
	authApi,
	authOperations,
	Brand,
	BrandClaim,
	Candidate,
	connectMongo,
	createAuditLog,
	Entry,
	findDuplicateEntry,
	mailOwners,
	News,
	plans,
	RawSource,
	Save,
	ScrapeJob,
	Sponsorship,
	Subscription,
	UpdateRequest,
	User,
} from "./admin-mutations-route-check.models.ts";
import {
	addSeedRows,
	asyncMock,
	findOne,
	orgMembers,
	resetIdSequence,
	state,
	type TestRole,
} from "./admin-mutations-route-check.store.ts";

// Module mocks, the admin app and the reset hook shared by the admin mutation
// route checks. admin-mutations.test.ts runs every check file in one isolated
// process, so these mocks are registered once and never leak into other tests.

export const processEntryById = asyncMock(() => ({ ok: true }));
export const embedEntry = mock(() => Promise.resolve());
export const processNewsById = asyncMock(() => ({ ok: true }));

export const scraperCalls: string[] = [];
const assertPublicHttpsUrl = asyncMock((value: string) => {
	const url = new URL(value);
	if (url.hostname === "private.example.test") {
		throw new Error("URL resolves to a private address");
	}
	return url;
});
export const runComponentLibraryImport = asyncMock(() => {
	scraperCalls.push("runComponentLibraryImport");
});
export const runGithubImport = asyncMock((jobId: string, count: number) => {
	scraperCalls.push(`runGithubImport:${jobId}:${count}`);
});
export const runDiscordImport = asyncMock((jobId: string, count: number) => {
	scraperCalls.push(`runDiscordImport:${jobId}:${count}`);
});
export const runTelegramImport = asyncMock((jobId: string, count: number) => {
	scraperCalls.push(`runTelegramImport:${jobId}:${count}`);
});
const discoverGitHubStars = asyncMock((count?: number) =>
	count === undefined
		? state.discoveredGithub
		: state.discoveredGithub.slice(0, count)
);
export const runJob = asyncMock((jobId: string) => {
	scraperCalls.push(`runJob:${jobId}`);
	const job = findOne(state.jobs, jobId);
	if (job) {
		job.status = "completed";
		job.extractedCount = 1;
	}
});
export const ingestGithubStars = asyncMock(() => {
	scraperCalls.push("ingestGithubStars");
	return { messages: 2, inserted: 1 };
});
export const ingestAllDiscordChannels = asyncMock(() => {
	scraperCalls.push("ingestAllDiscordChannels");
});
export const ingestTelegramPosts = asyncMock((days: number) => {
	scraperCalls.push(`ingestTelegramPosts:${days}`);
});
// The outlet the linker answers for a source address: the publisher of its
// host here, and none for a host that is not listed.
export const OUTLET_OF_HOST: Record<string, string> = {
	"news.example.test": "0000000000000000000000a1",
	"other.example.test": "0000000000000000000000a2",
};
export const linkStoryOutlet = asyncMock(
	(sourceUrl: string, _sourceName: string) =>
		OUTLET_OF_HOST[new URL(sourceUrl).hostname]
);
const claimAndRun = asyncMock((sourceKind: string) => `claimed-${sourceKind}`);
const pipelineCounts = asyncMock(() => ({
	ingested: 4,
	triaged: 3,
	catalog: 1,
	news: 1,
	skipped: 1,
	extracted: 1,
	newsWritten: 0,
	failed: 0,
	waitingTriage: 1,
	waitingExtract: 0,
	waitingNews: 1,
}));
export const backfillImages = asyncMock((limit: number) => ({
	processed: limit,
}));

const findOrgMember = asyncMock(
	(filter: { organizationId: string; userId: string }) =>
		orgMembers.find(
			(member) =>
				member.organizationId === filter.organizationId &&
				member.userId === filter.userId
		) ?? null
);

// The deletion of an account reads the teams and their members.
const teams = memoryDatabase({
	member: orgMembers,
	organization: [
		{ _id: "org-shared", name: "Night Shift" },
		{ _id: "org-second", name: "Day Shift" },
	],
});

mock.module("@updatenight/auth", () => ({ auth: { api: authApi } }));
mock.module("@updatenight/db", () => ({
	AdminMailAddress,
	AuditLog: { create: createAuditLog },
	Brand,
	BrandClaim,
	Candidate,
	client: {
		db: () => ({
			collection: (name: string) => ({
				find: (filter: Record<string, unknown>) =>
					teams.db.collection(name).find(filter),
				findOne: findOrgMember,
			}),
		}),
	},
	connectMongo,
	Entry,
	findDuplicateEntry,
	News,
	RawSource,
	Save,
	ScrapeJob,
	Sponsorship,
	Subscription,
	UpdateRequest,
	User,
}));
mock.module("@updatenight/ai", () => ({
	embedEntry,
	processEntryById,
	processNewsById,
}));
mock.module("@updatenight/scraper", () => ({
	assertPublicHttpsUrl,
	backfillImages,
	claimAndRun,
	claimImportJob,
	discoverGitHubStars,
	ingestAllDiscordChannels,
	ingestGithubStars,
	ingestTelegramPosts,
	isJobAlive,
	linkStoryOutlet,
	pipelineCounts,
	runComponentLibraryImport,
	runDiscordImport,
	runGithubImport,
	runJob,
	runTelegramImport,
}));

const { admin } = await import("../src/routes/admin.ts");

function adminAppForRole(role: TestRole) {
	const app = new Hono<AppEnv>();
	app.use("*", async (context, next) => {
		context.set(
			"user",
			role
				? { id: "route-test-admin", email: "admin@example.test", role }
				: null
		);
		context.set("twoStepCheck", async () => null);
		await next();
	});
	app.route("/admin", admin);
	return app;
}

export function callAdmin(
	role: TestRole,
	path: string,
	method = "POST",
	body?: unknown
): Promise<Response> {
	const headers = new Headers({ "x-route-test": "forwarded" });
	const init: RequestInit = { method, headers };
	if (body !== undefined) {
		headers.set("Content-Type", "application/json");
		init.body = JSON.stringify(body);
	}
	return Promise.resolve(adminAppForRole(role).request(`/admin${path}`, init));
}

export function resetMocks(): void {
	state.audit.splice(0);
	state.brands.splice(0);
	state.brandClaims.splice(0);
	state.candidates.splice(0);
	state.entries.splice(0);
	state.jobs.splice(0);
	state.news.splice(0);
	state.rawSources.splice(0);
	state.saves.splice(0);
	state.sessions.splice(0);
	state.sponsorships.splice(0);
	state.updateRequests.splice(0);
	state.users.splice(0);
	state.discoveredGithub.splice(0);
	authOperations.splice(0);
	mailOwners.clear();
	plans.clear();
	scraperCalls.splice(0);
	resetIdSequence();
	addSeedRows();
	mock.clearAllMocks();
}
