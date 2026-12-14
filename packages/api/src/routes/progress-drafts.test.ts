import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import { fakeQuery } from "@updatenight/db/testing/fake-query";
import {
	applyUpdate,
	type Doc,
	matchesFilter,
} from "@updatenight/db/testing/memory-mongo";
import { PROGRESS_DRAFT_MAX_PENDING } from "@updatenight/types/progress";
import { jsonInit, signedInGuards } from "../../test-fixtures/test-app.ts";
import type { AppEnv } from "../types.ts";

// The progress draft routes over a plain array that is filtered and updated
// the way MongoDB does, with the community post write stubbed out. What the
// tests hold the routes to: nothing posts without the approve call, a draft
// posts at most once, and every write checks the draft rules again.

class PostWriteError extends Error {
	readonly reason: string;
	constructor(reason: string, message: string) {
		super(message);
		this.reason = reason;
	}
}

const ADA = { id: "user-ada", email: "ada@example.test" };
const GRACE = { id: "user-grace", email: "grace@example.test" };
const GOOD_BODY =
	"Shipped CSV export on the billing page. Fixed the timezone bug in weekly reports.";
const POST_URL = /\/posts\/post-1$/;
const DAY_MS = 86_400_000;

let currentUser: AppEnv["Variables"]["user"] = ADA;
let drafts: Doc[] = [];
let publicProfiles = new Set<string>();
let nextId = 1;
let postFailure: PostWriteError | null = null;

const objectId = () => (nextId++).toString(16).padStart(24, "0");

const createCommunityPost = mock((_userId: string, _input: Doc) =>
	postFailure
		? Promise.reject(postFailure)
		: Promise.resolve({ id: "post-1", post: {} })
);

function findOne(filter: Doc) {
	return drafts.find((doc) => matchesFilter(doc, filter)) ?? null;
}

const ProgressDraft = {
	countDocuments: (filter: Doc) =>
		Promise.resolve(drafts.filter((doc) => matchesFilter(doc, filter)).length),
	create: mock((input: Doc) => {
		const doc: Doc = {
			_id: objectId(),
			createdAt: new Date(),
			decidedAt: null,
			postId: null,
			status: "pending",
			...input,
		};
		drafts.push(doc);
		return Promise.resolve({ toObject: () => ({ ...doc }) });
	}),
	find: (filter: Doc) =>
		fakeQuery(() =>
			drafts
				.filter((doc) => matchesFilter(doc, filter))
				.toSorted(
					(a, b) =>
						(b.createdAt as Date).getTime() - (a.createdAt as Date).getTime()
				)
		),
	findOne: (filter: Doc) => fakeQuery(() => findOne(filter)),
	findOneAndUpdate: (filter: Doc, update: Doc) =>
		fakeQuery(() => {
			const doc = findOne(filter);
			if (doc) {
				applyUpdate(doc, update);
			}
			return doc ? { ...doc } : null;
		}),
	updateOne: mock((filter: Doc, update: Doc) => {
		const doc = findOne(filter);
		if (doc) {
			applyUpdate(doc, update);
		}
		return Promise.resolve({ matchedCount: doc ? 1 : 0 });
	}),
};

mock.module("../middleware/guards.ts", () => signedInGuards(() => currentUser));
mock.module("@updatenight/db", () => ({ ProgressDraft }));
mock.module("./community-visibility.ts", () => ({
	publicProfileOf: (userId: string) =>
		Promise.resolve(publicProfiles.has(userId) ? { userId } : null),
}));
mock.module("../lib/community-posts.ts", () => ({
	createCommunityPost,
	PostWriteError,
}));
const { progressDrafts } = await import("./progress-drafts.ts");

function request(method: string, path: string, body?: unknown) {
	return progressDrafts.request(path, jsonInit(method, body));
}

function stored(userId: string, extra: Doc = {}): Doc {
	const doc: Doc = {
		_id: objectId(),
		body: GOOD_BODY,
		createdAt: new Date(),
		decidedAt: null,
		expiresAt: new Date(Date.now() + 30 * DAY_MS),
		postId: null,
		project: null,
		source: "cli",
		status: "pending",
		userId,
		...extra,
	};
	drafts.push(doc);
	return doc;
}

beforeEach(() => {
	currentUser = ADA;
	drafts = [];
	publicProfiles = new Set([ADA.id, GRACE.id]);
	postFailure = null;
});

afterEach(() => {
	mock.clearAllMocks();
});

describe("POST /progress-drafts", () => {
	it("saves a pending draft and posts nothing", async () => {
		const response = await request("POST", "/", {
			body: `  ${GOOD_BODY}  `,
			project: " billing\napp ",
		});

		expect(response.status).toBe(201);
		const { draft } = (await response.json()) as {
			draft: { body: string; id: string; project: string; source: string };
		};
		expect(draft.body).toBe(GOOD_BODY);
		expect(draft.project).toBe("billing app");
		expect(draft.source).toBe("cli");
		expect(drafts).toHaveLength(1);
		expect(drafts[0]?.status).toBe("pending");
		expect(createCommunityPost).not.toHaveBeenCalled();
	});

	it("answers 422 with every problem and saves nothing", async () => {
		const response = await request("POST", "/", { body: "Amazing!!! 🚀🚀" });

		expect(response.status).toBe(422);
		const body = (await response.json()) as {
			error: string;
			problems: { code: string }[];
		};
		expect(body.error).toBe("draft-rejected");
		expect(body.problems.map((problem) => problem.code)).toEqual([
			"too-short",
			"hype",
			"emoji",
			"shouting",
		]);
		expect(drafts).toEqual([]);
	});

	it("needs a public profile", async () => {
		publicProfiles.delete(ADA.id);
		const response = await request("POST", "/", { body: GOOD_BODY });

		expect(response.status).toBe(409);
		expect(((await response.json()) as { error: string }).error).toBe(
			"no-profile"
		);
	});

	it("refuses a visitor", async () => {
		currentUser = null;
		expect((await request("POST", "/", { body: GOOD_BODY })).status).toBe(401);
	});

	it("caps the drafts that wait for review", async () => {
		for (let index = 0; index < PROGRESS_DRAFT_MAX_PENDING; index += 1) {
			stored(ADA.id, { createdAt: new Date(Date.now() - 2 * DAY_MS) });
		}
		const response = await request("POST", "/", { body: GOOD_BODY });

		expect(response.status).toBe(429);
		expect(((await response.json()) as { message: string }).message).toContain(
			"un progress review"
		);
	});
});

describe("GET /progress-drafts", () => {
	it("lists only the member's own pending drafts, newest first", async () => {
		stored(ADA.id, { body: "Older draft about the export page" });
		stored(ADA.id, {
			body: "Newer draft about the export page",
			createdAt: new Date(Date.now() + 1000),
		});
		stored(ADA.id, { status: "posted" });
		stored(GRACE.id);
		stored(ADA.id, { expiresAt: new Date(Date.now() - 1000) });

		const response = await request("GET", "/");
		const { items } = (await response.json()) as { items: { body: string }[] };

		expect(items.map((item) => item.body)).toEqual([
			"Newer draft about the export page",
			"Older draft about the export page",
		]);
	});
});

describe("POST /progress-drafts/:id/approve", () => {
	it("posts the draft once as a build update", async () => {
		const draft = stored(ADA.id);
		const first = await request("POST", `/${draft._id}/approve`, {});

		expect(first.status).toBe(201);
		expect(await first.json()).toEqual({
			postId: "post-1",
			postUrl: expect.stringMatching(POST_URL),
		});
		expect(createCommunityPost).toHaveBeenCalledWith(ADA.id, {
			body: GOOD_BODY,
			tags: [],
			type: "build-update",
		});
		expect(draft.status).toBe("posted");
		expect(draft.postId).toBe("post-1");

		const second = await request("POST", `/${draft._id}/approve`, {});
		expect(second.status).toBe(404);
		expect(createCommunityPost).toHaveBeenCalledTimes(1);
	});

	it("posts the text the owner edited, checked again", async () => {
		const draft = stored(ADA.id);
		const edited = "Shipped the invoice PDF and fixed two rounding bugs.";

		const bad = await request("POST", `/${draft._id}/approve`, {
			body: "Revolutionary invoices",
		});
		expect(bad.status).toBe(422);
		expect(draft.status).toBe("pending");

		const good = await request("POST", `/${draft._id}/approve`, {
			body: edited,
		});
		expect(good.status).toBe(201);
		expect(draft.body).toBe(edited);
	});

	it("never posts another member's draft", async () => {
		const draft = stored(GRACE.id);
		const response = await request("POST", `/${draft._id}/approve`, {});

		expect(response.status).toBe(404);
		expect(createCommunityPost).not.toHaveBeenCalled();
		expect(draft.status).toBe("pending");
	});

	it("puts the draft back when the post cannot be written", async () => {
		const draft = stored(ADA.id);
		postFailure = new PostWriteError("too_many_writes", "Too many requests");

		const response = await request("POST", `/${draft._id}/approve`, {});

		expect(response.status).toBe(429);
		expect(draft.status).toBe("pending");
		expect(draft.decidedAt).toBeNull();
	});

	it("answers 404 for an id that is not an object id", async () => {
		expect((await request("POST", "/nope/approve", {})).status).toBe(404);
	});
});

describe("PATCH and DELETE /progress-drafts/:id", () => {
	it("edits a pending draft with the rules checked again", async () => {
		const draft = stored(ADA.id);

		const bad = await request("PATCH", `/${draft._id}`, { body: "Hi" });
		expect(bad.status).toBe(422);

		const good = await request("PATCH", `/${draft._id}`, {
			body: "Shipped the invoice PDF today.",
		});
		expect(good.status).toBe(200);
		expect(draft.body).toBe("Shipped the invoice PDF today.");
	});

	it("discards a draft without posting it", async () => {
		const draft = stored(ADA.id);
		const response = await request("DELETE", `/${draft._id}`);

		expect(response.status).toBe(200);
		expect(draft.status).toBe("discarded");
		expect(createCommunityPost).not.toHaveBeenCalled();
		expect((await request("DELETE", `/${draft._id}`)).status).toBe(404);
	});
});
