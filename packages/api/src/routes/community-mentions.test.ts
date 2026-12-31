import { beforeEach, describe, expect, it, mock } from "bun:test";
import type { Doc } from "@updatenight/db/testing/memory-mongo";
import type { MentionSuggestions } from "@updatenight/types";
import { memoryModel } from "../../test-fixtures/memory-model.ts";
import { fakeBudgetDatabase } from "../../test-fixtures/public-write-budgets.ts";
import {
	expectAllPass,
	expectLimitAnswer,
	holdClock,
} from "../../test-fixtures/rate-limits.ts";
import { appWithViewer } from "../../test-fixtures/test-app.ts";
import type { AppEnv } from "../types.ts";

// The composer's @ list: who may be suggested, in what order, what the
// answer holds, and how often it may be asked.

const budgets = fakeBudgetDatabase();
const profiles = memoryModel([]);
const follows = memoryModel([]);
const users = memoryModel([]);

mock.module("@updatenight/db", () => ({
	BuilderProfile: profiles,
	connectMongo: budgets.connectMongo,
	Follow: follows,
	User: users,
	View: budgets.View,
}));

const { communityMentionRoutes } = await import("./community-mentions.ts");
const { communityQuickSearchRoutes } = await import(
	"./community-quick-search.ts"
);
const { KEYWORD_SEARCH_PER_MINUTE } = await import("../lib/public-writes.ts");

type Viewer = AppEnv["Variables"]["user"];
const session = { viewer: null as Viewer };
const app = appWithViewer(
	"/community",
	communityMentionRoutes,
	() => session.viewer
);

const id = (n: number) => `ab${String(n).padStart(22, "0")}`;
const ADA = {
	email: "ada@example.test",
	id: id(1),
	name: "Ada",
} as unknown as Viewer;

function person(n: number, handle: string, displayName: string, more?: Doc) {
	profiles.rows.push({
		_id: id(100 + n),
		accountType: "builder",
		bio: "",
		contactEmail: `${handle}@example.test`,
		displayName,
		handle,
		headline: "",
		isPublic: true,
		userId: id(n),
		...more,
	});
	users.rows.push({
		_id: id(n),
		email: `${handle}@example.test`,
		image: `https://img.test/${handle}.png`,
	});
}

function follow(followerId: string, targetId: string, day: number) {
	follows.rows.push({
		createdAt: new Date(`2026-12-0${day}T10:00:00Z`),
		followerId,
		targetId,
		targetKind: "person",
	});
}

holdClock();

beforeEach(() => {
	for (const model of [profiles, follows, users]) {
		model.rows.length = 0;
	}
	budgets.reset();
	session.viewer = ADA;
	person(1, "ada", "Ada Lovelace");
	person(2, "adam", "Adam Smith", { headline: "Builds small CLIs" });
	person(3, "grace", "Grace Adams", { accountType: "employer" });
	person(4, "adsecret", "Ad Secret", { isPublic: false });
	person(5, "linus", "Linus T");
});

function ask(q: string, address = "203.0.113.7") {
	return app.request(`/community/mentions?q=${encodeURIComponent(q)}`, {
		headers: { "x-forwarded-for": address },
	});
}

async function people(q: string) {
	const response = await ask(q);
	expect(response.status).toBe(200);
	return ((await response.json()) as MentionSuggestions).people;
}

const handles = async (q: string) => (await people(q)).map((one) => one.handle);

describe("GET /community/mentions", () => {
	it("suggests public profiles only, and never the viewer", async () => {
		expect(await handles("ad")).toEqual(["adam", "grace"]);
		session.viewer = null;
		expect(await handles("ad")).toEqual(["ada", "adam", "grace"]);
	});

	it("never suggests a private profile, also when the viewer follows it", async () => {
		follow(id(1), id(4), 1);

		expect(await handles("adsecret")).toEqual([]);
		expect(await handles("")).toEqual([]);
	});

	it("answers no email, no user id and nothing but the listed fields", async () => {
		const text = await (await ask("ad")).text();

		expect(text).not.toContain("example.test");
		expect(text).not.toContain(id(2));
		expect((JSON.parse(text) as MentionSuggestions).people[0]).toEqual({
			accountType: "builder",
			displayName: "Adam Smith",
			followed: false,
			handle: "adam",
			hint: "Builds small CLIs",
			image: "https://img.test/adam.png",
		});
	});

	it("may not be kept by a shared cache", async () => {
		expect((await ask("ad")).headers.get("cache-control")).toBe(
			"private, no-store"
		);
	});

	it("starts with the people the viewer follows, and only theirs", async () => {
		follow(id(1), id(5), 1);
		follow(id(2), id(3), 2);

		const [first, ...rest] = await people("");
		expect(first?.handle).toBe("linus");
		expect(first?.followed).toBe(true);
		expect(rest).toEqual([]);

		session.viewer = null;
		expect(await people("")).toEqual([]);
	});

	it("finds the exact handle among many that start the same", async () => {
		for (let n = 10; n < 60; n++) {
			person(n, `bo${String(n)}`, `Bo ${n}`);
		}
		person(60, "bo", "Zoe");

		const found = await handles("bo");
		expect(found[0]).toBe("bo");
		expect(found).toHaveLength(8);
	});

	it("finds a followed person among many that start the same", async () => {
		for (let n = 10; n < 60; n++) {
			person(n, `bo${String(n)}`, `Bo ${n}`);
		}
		follow(id(1), id(59), 1);

		expect((await handles("bo"))[0]).toBe("bo59");
	});

	it("takes what is typed literally, with or without the @", async () => {
		expect(await handles("@ADAM")).toEqual(["adam", "grace"]);
		expect(await handles(".*")).toEqual([]);
		expect(await handles("(a+)+$")).toEqual([]);
		expect((await ask("x".repeat(41))).status).toBe(400);
	});

	it("stops a caller who asks too often, and nobody else", async () => {
		session.viewer = null;
		await expectAllPass(KEYWORD_SEARCH_PER_MINUTE, () => ask("ad"));
		await expectLimitAnswer(await ask("ad"), "rate_limit", 60);

		expect((await ask("ad", "203.0.113.8")).status).toBe(200);
	});

	it("is served beside the composer's quick search", async () => {
		const mounted = appWithViewer(
			"/community",
			communityQuickSearchRoutes,
			() => session.viewer
		);
		const response = await mounted.request("/community/mentions?q=adam");
		expect(response.status).toBe(200);
	});
});
