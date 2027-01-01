import { describe, expect, it, mock } from "bun:test";
import type { AccountInsights } from "@updatenight/types/account-insights";
import { Hono } from "hono";
import type { InsightPerson } from "../lib/account-insights-data.ts";
import { PublicWriteLimitError } from "../lib/public-writes.ts";
import type { AppEnv } from "../types.ts";
import {
	type AccountInsightsDeps,
	createAccountInsightsRoutes,
} from "./account-insights.ts";

const HASH = /^[a-f\d]{64}$/;
const BROWSER = "Mozilla/5.0 (X11; Linux x86_64) Firefox/145.0";
const POST_ID = "0123456789abcdef01234567";
const PEOPLE: InsightPerson[] = ["ada", "grace"].map((handle) => ({
	handle,
	name: handle,
	profileId: `${handle}-profile`,
	userId: `${handle}-user`,
	websiteUrl: null,
}));

type User = { id: string; role?: string } | null;

function setup(user: User, overrides: Partial<AccountInsightsDeps> = {}) {
	const deps: AccountInsightsDeps = {
		findPerson: mock(
			async (by) =>
				PEOPLE.find((person) =>
					"handle" in by
						? person.handle === by.handle
						: person.userId === by.userId
				) ?? null
		),
		loadInsights: mock(
			async (person) =>
				({ handle: person.handle }) as unknown as AccountInsights
		),
		loadPosts: mock(async (_userId, query) => ({
			items: [],
			limit: 20,
			page: query.page,
			total: 0,
		})),
		recordVisit: mock(async () => true),
		...overrides,
	};
	const app = new Hono<AppEnv>();
	app.use("*", async (c, next) => {
		c.set("user", user as AppEnv["Variables"]["user"]);
		c.set("session", null);
		c.set("twoStepCheck", async () => null);
		await next();
	});
	app.route("/", createAccountInsightsRoutes(deps));
	return { app, deps };
}

describe("who may read the insights of an account", () => {
	it("gives the owner their own, and no cache keeps them", async () => {
		const { app } = setup({ id: "ada-user" });
		const res = await app.request("/account-insights?range=7");
		expect(res.status).toBe(200);
		expect(res.headers.get("cache-control")).toBe("private, no-store");
		expect(await res.json()).toEqual({ handle: "ada" });
	});

	it("gives another member their own numbers, never those of ada", async () => {
		const { app } = setup({ id: "grace-user" });
		const res = await app.request(
			"/account-insights?handle=ada&userId=ada-user"
		);
		expect(await res.json()).toEqual({ handle: "grace" });
	});

	it("refuses a signed-out visitor everywhere", async () => {
		const { app, deps } = setup(null);
		for (const path of [
			"/account-insights",
			"/account-insights/posts",
			"/account-insights/staff/ada",
		]) {
			expect((await app.request(path)).status).toBe(401);
		}
		expect(deps.loadInsights).not.toHaveBeenCalled();
		expect(deps.loadPosts).not.toHaveBeenCalled();
	});

	it("says not found to an account without a profile", async () => {
		const { app } = setup({ id: "new-user" });
		expect((await app.request("/account-insights")).status).toBe(404);
	});

	it("opens anyone's for staff only", async () => {
		const path = "/account-insights/staff/ada";
		for (const user of [
			{ id: "grace-user" },
			{ id: "ada-user" },
			{ id: "ed", role: "editor" },
		]) {
			expect((await setup(user).app.request(path)).status).toBe(403);
		}
		const { app } = setup({ id: "boss", role: "admin" });
		const res = await app.request(path);
		expect(res.status).toBe(200);
		expect(res.headers.get("cache-control")).toBe("private, no-store");
		expect(await res.json()).toEqual({ handle: "ada" });
		const missing = await app.request("/account-insights/staff/nobody");
		expect(missing.status).toBe(404);
	});

	it("falls back on a wrong range and passes the time zone on", async () => {
		const { app, deps } = setup({ id: "ada-user" });
		await app.request("/account-insights?range=999&tz=Europe%2FBerlin");
		expect(deps.loadInsights).toHaveBeenCalledWith(PEOPLE[0], {
			range: "30",
			timeZone: "Europe/Berlin",
		});
	});

	it("lists the posts of the signed-in account alone", async () => {
		const { app, deps } = setup({ id: "ada-user" });
		await app.request(
			"/account-insights/posts?type=replies&sort=views&q=ship&page=2&userId=grace-user"
		);
		expect(deps.loadPosts).toHaveBeenCalledWith("ada-user", {
			page: 2,
			q: "ship",
			sort: "views",
			type: "replies",
		});
	});
});

describe("counting a visit", () => {
	const post = (
		app: ReturnType<typeof setup>["app"],
		body: unknown,
		agent = BROWSER
	) =>
		app.request("/account-insights/visit", {
			body: JSON.stringify(body),
			headers: { "content-type": "application/json", "user-agent": agent },
			method: "POST",
		});
	const VISIT = { id: POST_ID, kind: "post", source: "feed" };

	it("counts for a visitor under a hashed identity", async () => {
		const { app, deps } = setup(null);
		const res = await post(app, VISIT);
		expect(await res.json()).toEqual({ counted: true, ok: true });
		expect(deps.recordVisit).toHaveBeenCalledWith(VISIT, {
			country: null,
			identity: expect.stringMatching(HASH),
			userId: undefined,
		});
	});

	it("does not count bots", async () => {
		const { app, deps } = setup(null);
		const res = await post(app, VISIT, "Googlebot/2.1");
		expect(await res.json()).toEqual({ counted: false, ok: true });
		expect(deps.recordVisit).not.toHaveBeenCalled();
	});

	it("refuses what it does not know", async () => {
		const { app, deps } = setup(null);
		for (const body of [
			{},
			{ ...VISIT, source: "https://example.com/secret" },
			{ handle: "", kind: "link" },
			{ handle: "ada", kind: "entry" },
		]) {
			expect((await post(app, body)).status).toBe(400);
		}
		expect(deps.recordVisit).not.toHaveBeenCalled();
	});

	it("answers 429 when the budget is used up", async () => {
		const { app } = setup(null, {
			recordVisit: mock(() =>
				Promise.reject(new PublicWriteLimitError("Too many requests"))
			),
		});
		expect((await post(app, VISIT)).status).toBe(429);
	});
});
