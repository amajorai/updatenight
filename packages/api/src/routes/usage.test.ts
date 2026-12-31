import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import { fakeQuery } from "@updatenight/db/testing/fake-query";
import {
	applyUpdate,
	type Doc,
	matchesFilter,
} from "@updatenight/db/testing/memory-mongo";
import type { UsageDayRow } from "@updatenight/types/usage";
import { jsonInit, signedInGuards } from "../../test-fixtures/test-app.ts";
import { dayString, todayNumber } from "../lib/usage-schemas.ts";
import type { AppEnv } from "../types.ts";

// The usage routes over plain arrays that are filtered and updated the way
// MongoDB does. The aggregation of the leaderboard is done by hand here with
// the same $match, so a filter that let opted-out people through would show.

class PublicWriteLimitError extends Error {}

const ADA = { id: "user-ada", email: "ada@example.test" };
const GRACE = { id: "user-grace", email: "grace@example.test" };
const HIDDEN = { id: "user-hidden", email: "hidden@example.test" };
const TODAY = dayString(todayNumber());
const YESTERDAY = dayString(todayNumber() - 1);
const SYNC_OFF_MESSAGE =
	/^Turn on usage sharing at https?:\/\/\S+\/account#token-usage first\.$/;
const ADA_PROFILE_URL = /\/people\/ada$/;

let currentUser: AppEnv["Variables"]["user"] = ADA;
let profiles: Doc[] = [];
let usageRows: Doc[] = [];
let overBudget = false;

const admitUsageWrite = mock(() =>
	overBudget
		? Promise.reject(new PublicWriteLimitError("Too many requests"))
		: Promise.resolve()
);

const BuilderProfile = {
	find: (filter: Doc) =>
		fakeQuery(() => profiles.filter((doc) => matchesFilter(doc, filter))),
	findOne: (filter: Doc) =>
		fakeQuery(() => profiles.find((doc) => matchesFilter(doc, filter)) ?? null),
	updateOne: mock((filter: Doc, update: Doc) => {
		const doc = profiles.find((row) => matchesFilter(row, filter));
		if (doc) {
			applyUpdate(doc, update);
		}
		return Promise.resolve({ matchedCount: doc ? 1 : 0 });
	}),
};

interface Upsert {
	updateOne: { filter: Doc; update: Doc; upsert: boolean };
}

let lastId = 0;
function newId(): string {
	lastId += 1;
	return `usage-${lastId}`;
}

const UsageDay = {
	aggregate: (pipeline: Doc[]) => {
		const match = (pipeline[0] as { $match: Doc }).$match;
		const sums = new Map<string, Doc>();
		for (const doc of usageRows.filter((row) => matchesFilter(row, match))) {
			const key = `${doc.userId}|${doc.tool}`;
			const sum = sums.get(key) ?? {
				costUsd: 0,
				tokens: 0,
				tool: doc.tool,
				userId: doc.userId,
			};
			sum.tokens =
				(sum.tokens as number) +
				(doc.inputTokens as number) +
				(doc.outputTokens as number) +
				(doc.cacheReadTokens as number) +
				(doc.cacheWriteTokens as number);
			sum.costUsd = (sum.costUsd as number) + (doc.costUsd as number);
			sums.set(key, sum);
		}
		return Promise.resolve([...sums.values()]);
	},
	deleteMany: mock((filter: Doc) => {
		const before = usageRows.length;
		usageRows = usageRows.filter((doc) => !matchesFilter(doc, filter));
		return Promise.resolve({ deletedCount: before - usageRows.length });
	}),
	distinct: (field: string, filter: Doc) =>
		Promise.resolve([
			...new Set(
				usageRows
					.filter((doc) => matchesFilter(doc, filter))
					.map((d) => d[field])
			),
		]),
	find: (filter: Doc) =>
		fakeQuery(() => usageRows.filter((doc) => matchesFilter(doc, filter))),
	bulkWrite: mock((writes: Upsert[]) => {
		for (const { updateOne } of writes) {
			let doc = usageRows.find((row) => matchesFilter(row, updateOne.filter));
			if (!doc) {
				doc = { _id: newId(), ...updateOne.filter };
				usageRows.push(doc);
			}
			applyUpdate(doc, updateOne.update);
		}
		return Promise.resolve();
	}),
};

const User = { find: () => fakeQuery([]) };

mock.module("../middleware/guards.ts", () => signedInGuards(() => currentUser));
mock.module("../lib/public-writes.ts", () => ({
	admitUsageWrite,
	PublicWriteLimitError,
}));
mock.module("@updatenight/db", () => ({ BuilderProfile, UsageDay, User }));
const { usage } = await import("./usage.ts");

function profile(userId: string, handle: string, extra: Doc = {}): Doc {
	return {
		displayName: handle.toUpperCase(),
		handle,
		isPublic: true,
		usageOnLeaderboard: false,
		usageSharing: false,
		userId,
		...extra,
	};
}

function row(overrides: Partial<UsageDayRow> = {}): UsageDayRow {
	return {
		cacheReadTokens: 0,
		cacheWriteTokens: 0,
		costUsd: 1,
		day: TODAY,
		inputTokens: 100,
		model: "claude-opus-4-5",
		outputTokens: 0,
		project: "updatenight",
		tool: "claude-code",
		...overrides,
	};
}

function stored(userId: string, overrides: Partial<UsageDayRow> = {}): Doc {
	return { _id: newId(), ...row(overrides), userId };
}

const syncBody = (rows: UsageDayRow[], device?: string) => ({
	device,
	pricesAsOf: "2026-12-01",
	rows,
});

const LAPTOP = "3b7c1c9e-5d0a-4c55-9a53-0f5f7d1f2a01";
const DESKTOP = "a4a0f0de-27b6-4f0c-8d6e-6c1a2b3c4d02";
/** The stored rows as "computer model tokens", in order. */
const storedByDevice = () =>
	usageRows
		.map((doc) => `${doc.device ?? "none"} ${doc.model} ${doc.inputTokens}`)
		.toSorted();

function post(path: string, body: unknown) {
	return usage.request(path, jsonInit("POST", body));
}

// The routes are off unless USAGE_SYNC_ENABLED is "true"; the tests below
// run them on, and the switch's own tests turn it off.
const savedSwitch = process.env.USAGE_SYNC_ENABLED;

afterEach(() => {
	if (savedSwitch === undefined) {
		delete process.env.USAGE_SYNC_ENABLED;
	} else {
		process.env.USAGE_SYNC_ENABLED = savedSwitch;
	}
});

beforeEach(() => {
	process.env.USAGE_SYNC_ENABLED = "true";
	currentUser = ADA;
	overBudget = false;
	profiles = [
		profile(ADA.id, "ada", { usageSharing: true }),
		profile(GRACE.id, "grace"),
	];
	usageRows = [];
});

afterEach(() => {
	mock.clearAllMocks();
});

describe("POST /usage/sync", () => {
	it("answers 403 with the settings address while sharing is off", async () => {
		currentUser = GRACE;
		const response = await post("/sync", syncBody([row()]));

		expect(response.status).toBe(403);
		const body = (await response.json()) as { error: string; message: string };
		expect(body.error).toBe("usage-sync-off");
		expect(body.message).toMatch(SYNC_OFF_MESSAGE);
		expect(UsageDay.bulkWrite).not.toHaveBeenCalled();
	});

	it("refuses a visitor", async () => {
		currentUser = null;
		expect((await post("/sync", syncBody([row()]))).status).toBe(401);
	});

	it("refuses a project path and stores nothing", async () => {
		const response = await post(
			"/sync",
			syncBody([row({ project: "/home/ada/updatenight" })])
		);

		expect(response.status).toBe(400);
		expect(usageRows).toEqual([]);
	});

	it("replaces the stored rows of the days it sends, and only those", async () => {
		usageRows = [
			stored(ADA.id, { day: YESTERDAY, model: "old-yesterday" }),
			stored(ADA.id, { day: TODAY, model: "old-today" }),
			stored(GRACE.id, { day: TODAY, model: "grace-today" }),
		];

		const response = await post(
			"/sync",
			syncBody([row({ model: "new-today" }), row({ model: "new-today-2" })])
		);

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			profileUrl: expect.stringMatching(ADA_PROFILE_URL),
			stored: 2,
		});
		const models = usageRows
			.filter((doc) => doc.userId === ADA.id)
			.map((doc) => doc.model)
			.toSorted();
		expect(models).toEqual(["new-today", "new-today-2", "old-yesterday"]);
		expect(usageRows.some((doc) => doc.model === "grace-today")).toBe(true);
	});

	it("takes the new totals of a row it already has", async () => {
		usageRows = [stored(ADA.id, { inputTokens: 100 })];

		await post("/sync", syncBody([row({ inputTokens: 250 })]));

		expect(usageRows.map((doc) => doc.inputTokens)).toEqual([250]);
	});

	it("adds up two computers that worked on the same day", async () => {
		await post("/sync", syncBody([row({ inputTokens: 100 })], LAPTOP));
		await post("/sync", syncBody([row({ inputTokens: 40 })], DESKTOP));

		expect(usageRows).toHaveLength(2);
		const mine = (await (await usage.request("/me")).json()) as {
			summary: { totals: { tokens: number } };
		};
		expect(mine.summary.totals.tokens).toBe(140);
	});

	it("replaces only the rows of the computer that syncs", async () => {
		await post("/sync", syncBody([row({ model: "a" })], LAPTOP));
		await post("/sync", syncBody([row({ model: "a" })], DESKTOP));
		await post(
			"/sync",
			syncBody([row({ inputTokens: 7, model: "b" })], LAPTOP)
		);

		expect(storedByDevice()).toEqual([`${LAPTOP} b 7`, `${DESKTOP} a 100`]);
	});

	it("takes the place of rows without a computer on the days it sends", async () => {
		usageRows = [
			stored(ADA.id, { model: "a" }),
			{ ...stored(ADA.id, { model: "b" }), device: "" },
			stored(ADA.id, { day: YESTERDAY, model: "kept" }),
		];

		await post("/sync", syncBody([row({ model: "a" })], LAPTOP));

		expect(storedByDevice()).toEqual([`${LAPTOP} a 100`, "none kept 100"]);
	});

	it("still takes a sync without a computer, and leaves the others alone", async () => {
		usageRows = [stored(ADA.id, { model: "a" })];
		usageRows.push({ ...stored(ADA.id, { model: "a" }), device: LAPTOP });

		await post("/sync", syncBody([row({ inputTokens: 5, model: "a" })]));

		expect(storedByDevice()).toEqual([" a 5", `${LAPTOP} a 100`]);
	});

	it("keeps the stored day when the new rows can not be written", async () => {
		usageRows = [stored(ADA.id, { model: "old-today" })];
		UsageDay.bulkWrite.mockImplementationOnce(() =>
			Promise.reject(new Error("The database is away"))
		);

		const response = await post("/sync", syncBody([row()]));

		expect(response.status).toBe(500);
		expect(usageRows.map((doc) => doc.model)).toEqual(["old-today"]);
	});

	it("answers 429 when the write budget is used up", async () => {
		overBudget = true;
		expect((await post("/sync", syncBody([row()]))).status).toBe(429);
		expect(UsageDay.deleteMany).not.toHaveBeenCalled();
	});
});

describe("PATCH /usage/settings", () => {
	const patch = (body: unknown) =>
		usage.request("/settings", jsonInit("PATCH", body));

	it("turns sharing on without putting anybody on the leaderboard", async () => {
		currentUser = GRACE;
		const response = await patch({ usageSharing: true });

		expect(await response.json()).toEqual({
			usageOnLeaderboard: false,
			usageSharing: true,
		});
	});

	it("refuses the leaderboard without sharing", async () => {
		currentUser = GRACE;
		expect((await patch({ usageOnLeaderboard: true })).status).toBe(409);
	});

	it("deletes the stored rows and leaves the board when sharing goes off", async () => {
		profiles[0] = profile(ADA.id, "ada", {
			usageOnLeaderboard: true,
			usageSharing: true,
		});
		usageRows = [stored(ADA.id), stored(GRACE.id)];

		const response = await patch({ usageSharing: false });

		expect(await response.json()).toEqual({
			usageOnLeaderboard: false,
			usageSharing: false,
		});
		expect(usageRows.map((doc) => doc.userId)).toEqual([GRACE.id]);
	});

	it("needs a profile first", async () => {
		currentUser = HIDDEN;
		const response = await patch({ usageSharing: true });

		expect(response.status).toBe(409);
		expect(((await response.json()) as { error: string }).error).toBe(
			"no-profile"
		);
	});
});

describe("reading usage", () => {
	it("shows a person's usage only while sharing is on", async () => {
		usageRows = [stored(ADA.id), stored(ADA.id, { day: YESTERDAY })];

		const shared = await usage.request("/users/ADA");
		expect(shared.status).toBe(200);
		const body = (await shared.json()) as {
			summary: { streak: { current: number }; totals: { tokens: number } };
		};
		expect(body.summary.totals.tokens).toBe(200);
		expect(body.summary.streak.current).toBe(2);

		expect((await usage.request("/users/grace")).status).toBe(404);
		expect((await usage.request("/users/nobody")).status).toBe(404);
	});

	it("hides usage of a private profile", async () => {
		profiles[0] = profile(ADA.id, "ada", {
			isPublic: false,
			usageSharing: true,
		});
		expect((await usage.request("/users/ada")).status).toBe(404);
	});

	it("tells the owner their switches and the command", async () => {
		usageRows = [stored(ADA.id)];
		const body = (await (await usage.request("/me")).json()) as Doc;

		expect(body.command).toBe("un usage --sync");
		expect(body.settings).toEqual({
			usageOnLeaderboard: false,
			usageSharing: true,
		});
	});
});

describe("GET /usage/leaderboard", () => {
	beforeEach(() => {
		profiles = [
			profile(ADA.id, "ada", { usageOnLeaderboard: true, usageSharing: true }),
			// Sharing on, but not on the board.
			profile(GRACE.id, "grace", { usageSharing: true }),
			// On the board, but the profile is private.
			profile(HIDDEN.id, "hidden", {
				isPublic: false,
				usageOnLeaderboard: true,
				usageSharing: true,
			}),
		];
		usageRows = [
			stored(ADA.id, { inputTokens: 10 }),
			stored(GRACE.id, { inputTokens: 1_000_000 }),
			stored(HIDDEN.id, { inputTokens: 2_000_000 }),
		];
	});

	it("lists only people who chose the board, and counts them", async () => {
		const response = await usage.request("/leaderboard?period=all");
		const body = (await response.json()) as {
			count: number;
			items: { handle: string; rank: number; topTool: string }[];
		};

		expect(body.count).toBe(1);
		expect(body.items.map((item) => item.handle)).toEqual(["ada"]);
		expect(body.items[0]).toMatchObject({ rank: 1, topTool: "claude-code" });
		expect(JSON.stringify(body)).not.toContain("grace");
		expect(JSON.stringify(body)).not.toContain("hidden");
	});

	it("counts only today for the day tab", async () => {
		usageRows = [stored(ADA.id, { day: dayString(todayNumber() - 3) })];
		const body = (await (
			await usage.request("/leaderboard?period=day")
		).json()) as { count: number; items: unknown[] };

		expect(body.count).toBe(1);
		expect(body.items).toEqual([]);
	});

	it("is empty with a count of zero when nobody opted in", async () => {
		profiles = [profile(GRACE.id, "grace", { usageSharing: true })];
		const body = await (await usage.request("/leaderboard")).json();

		expect(body).toEqual({
			count: 0,
			items: [],
			period: "week",
			rank: "tokens",
		});
	});

	it("refuses an unknown tab and a limit over 100", async () => {
		expect((await usage.request("/leaderboard?rank=vibes")).status).toBe(400);
		expect((await usage.request("/leaderboard?limit=500")).status).toBe(400);
	});
});

describe("the USAGE_SYNC_ENABLED switch", () => {
	it("serves every route while it is true", async () => {
		usageRows = [stored(ADA.id)];

		expect((await usage.request("/users/ada")).status).toBe(200);
		expect((await usage.request("/leaderboard")).status).toBe(200);
	});

	it("answers 404 while it is unset", async () => {
		delete process.env.USAGE_SYNC_ENABLED;

		expect((await usage.request("/leaderboard")).status).toBe(404);
	});

	it("answers 404 everywhere and stores nothing while it is false", async () => {
		process.env.USAGE_SYNC_ENABLED = "false";
		usageRows = [stored(ADA.id)];

		expect((await post("/sync", syncBody([row()]))).status).toBe(404);
		expect(
			(
				await usage.request(
					"/settings",
					jsonInit("PATCH", { usageSharing: false })
				)
			).status
		).toBe(404);
		expect((await usage.request("/me")).status).toBe(404);
		expect((await usage.request("/users/ada")).status).toBe(404);
		expect((await usage.request("/leaderboard")).status).toBe(404);
		expect(UsageDay.bulkWrite).not.toHaveBeenCalled();
		expect(UsageDay.deleteMany).not.toHaveBeenCalled();
	});
});
