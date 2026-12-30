import { mock } from "bun:test";
import assert from "node:assert/strict";

process.env.DATABASE_URL =
	"mongodb://127.0.0.1:27018/updatenight-component-library-route-tests";
process.env.BETTER_AUTH_SECRET ??=
	"component-library-route-test-secret-with-more-than-32-characters";
process.env.BETTER_AUTH_URL ??= "http://localhost:3000";

const jobId = "component-library-job";
const rawSourceId = "component-library-source";
let selectedComponents = [];
let routeEntry = {
	_id: "entry-1",
	kind: "tool",
	status: "draft",
};

const connectMongo = mock(async () => undefined);
const createJob = mock(async () => ({ _id: { toString: () => jobId } }));
const findJob = mock(async () => null);
const findRawSource = mock(async () => ({
	_id: { toString: () => rawSourceId },
}));
const findComponents = mock(() => ({
	select: mock(() => ({ lean: mock(async () => selectedComponents) })),
}));
const countEntries = mock(async () => 1);
const updateEntries = mock(async () => undefined);
const findEntryById = mock(async () => routeEntry);
const findEntryByIdAndUpdate = mock((_id, update) => {
	routeEntry = { ...routeEntry, ...update.$set };
	return routeEntry;
});
const createAuditLog = mock(async () => undefined);
const runComponentLibraryImport = mock(async () => undefined);
const processEntryById = mock(async () => ({ ok: true }));
const assertPublicHttpsUrl = mock(async (value) => new URL(value));

const signedInAdmin = () => async (context, next) => {
	context.set("user", { id: "admin-route-test-user" });
	await next();
};
mock.module("../src/middleware/guards.ts", () => ({
	requireRoleMiddleware: signedInAdmin,
	requireUserMiddleware: signedInAdmin,
}));
mock.module("@updatenight/auth", () => ({ auth: {} }));
mock.module("@updatenight/db", () => ({
	connectMongo,
	Entry: {
		countDocuments: countEntries,
		find: findComponents,
		findById: findEntryById,
		findByIdAndUpdate: findEntryByIdAndUpdate,
		updateMany: updateEntries,
	},
	AuditLog: { create: createAuditLog },
	RawSource: { findOneAndUpdate: findRawSource },
	ScrapeJob: { create: createJob, findById: findJob },
}));
mock.module("@updatenight/scraper", () => ({
	assertPublicHttpsUrl,
	runComponentLibraryImport,
}));
mock.module("@updatenight/ai", () => ({ processEntryById }));

const { admin } = await import("../src/routes/admin.ts");
const componentsUrl = "https://ui.shadcn.com/docs/components";
const importResponse = await admin.request("/scrape/component-library", {
	method: "POST",
	headers: { "Content-Type": "application/json" },
	body: JSON.stringify({ name: "shadcn/ui", componentsUrl }),
});

assert.equal(importResponse.status, 200);
assert.deepEqual(await importResponse.json(), { jobId });
assert.equal(connectMongo.mock.calls.length, 1);
assert.deepEqual(createJob.mock.calls[0]?.[0], {
	status: "queued",
	sourceKind: "component-library",
	inputSize: 1,
	extractedCount: 0,
	errors: [],
});
assert.deepEqual(findRawSource.mock.calls[0]?.[0], {
	kind: "component-library",
	url: componentsUrl,
});
assert.equal(findRawSource.mock.calls[0]?.[1].$set.ref, jobId);
assert.equal(findRawSource.mock.calls[0]?.[1].$set.processed, false);
await new Promise((resolve) => setTimeout(resolve, 0));
assert.deepEqual(runComponentLibraryImport.mock.calls[0], [jobId, rawSourceId]);

selectedComponents = [
	{
		_id: "component-one",
		componentPreview: undefined,
		kind: "component",
		parentLibraryId: "published-library",
	},
	{
		_id: "component-two",
		componentPreview: {},
		kind: "component",
		parentLibraryId: "published-library",
	},
];
const publishResponse = await admin.request("/entries/bulk-publish", {
	method: "POST",
	headers: { "Content-Type": "application/json" },
	body: JSON.stringify({ ids: ["component-without-preview"] }),
});
assert.equal(publishResponse.status, 400);
assert.match(
	(await publishResponse.json()).error,
	/2 selected components need a live demo or preview image\/video before publishing/
);
assert.equal(updateEntries.mock.calls.length, 0);

selectedComponents = [
	{
		_id: "component-with-preview",
		componentPreview: { type: "demo", demoId: "button" },
		kind: "component",
		parentLibraryId: "published-library",
	},
];
const allowedPublishResponse = await admin.request("/entries/bulk-publish", {
	method: "POST",
	headers: { "Content-Type": "application/json" },
	body: JSON.stringify({ ids: ["component-with-preview"] }),
});
assert.equal(allowedPublishResponse.status, 200);
assert.deepEqual(await allowedPublishResponse.json(), { ok: true });
assert.equal(updateEntries.mock.calls.length, 1);

const entryPatch = {
	body: {
		gettingStarted: "Install the package",
		keyFeatures: ["Array fields", "Detailed body"],
		limitations: "Requires an account",
		overview: "Updated overview",
		useCases: "Used in regression tests",
	},
	categories: ["AI", "Testing"],
	name: "Updated route entry",
	tags: ["reliable", "tested"],
};
const entryPatchResponse = await admin.request("/entries/entry-1", {
	method: "PATCH",
	headers: { "Content-Type": "application/json" },
	body: JSON.stringify(entryPatch),
});
assert.equal(entryPatchResponse.status, 200);
assert.deepEqual(findEntryByIdAndUpdate.mock.calls[0]?.[1], {
	$set: entryPatch,
});
assert.deepEqual(await entryPatchResponse.json(), {
	...routeEntry,
});
assert.deepEqual(createAuditLog.mock.calls[0]?.[0], {
	actorId: "admin-route-test-user",
	action: "entry.update",
	targetId: "entry-1",
});

const invalidEntryPatchResponse = await admin.request("/entries/entry-1", {
	method: "PATCH",
	headers: { "Content-Type": "application/json" },
	body: JSON.stringify({ categories: "AI, Testing" }),
});
assert.equal(invalidEntryPatchResponse.status, 400);
assert.equal(findEntryByIdAndUpdate.mock.calls.length, 1);
process.stdout.write("route integration passed\n");
