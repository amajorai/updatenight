import { afterAll, beforeEach, describe, expect, it } from "bun:test";
import {
	signConfirmToken,
	signManageToken,
} from "@updatenight/db/newsletter-tokens";
import {
	answers,
	called,
	KEYS,
	post,
	READER,
	request,
	resetRoutes,
	restoreEnv,
	signIn,
	USER,
} from "./newsletter.fixtures.ts";

beforeEach(resetRoutes);
afterAll(restoreEnv);

// The routes check the signature themselves before they count a request
// (newsletter-budget.test.ts), so these are tokens the test secret signed.
const CONFIRM = signConfirmToken(KEYS, {
	now: new Date(),
	subscriberId: READER,
});
const MANAGE = signManageToken(KEYS, { subscriberId: READER });

describe("subscribe and confirm", () => {
	it("answers the same for every address and never caches", async () => {
		answers.subscribeReader = { ok: true, value: { ok: true } };
		const response = await post("/newsletter/subscribe", {
			email: "a@example.com",
			source: "home-hero",
		});
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ ok: true });
		expect(response.headers.get("cache-control")).toBe("no-store");
		expect(called("subscribeReader")[0]?.args[0]).toEqual({
			email: "a@example.com",
			source: "home-hero",
		});
	});

	it("maps refusals to the contract", async () => {
		answers.subscribeReader = { ok: false, reason: "bad_address" };
		expect(
			(await post("/newsletter/subscribe", { email: "nope" })).status
		).toBe(400);
		answers.subscribeReader = { ok: false, reason: "unavailable" };
		const down = await post("/newsletter/subscribe", {
			email: "a@example.com",
		});
		expect(down.status).toBe(503);
		expect(await down.json()).toMatchObject({ reason: "unavailable" });
		expect((await post("/newsletter/subscribe", { email: 42 })).status).toBe(
			400
		);
		answers.confirmReader = { ok: false, reason: "expired" };
		const expired = await post("/newsletter/confirm", { token: CONFIRM });
		expect(expired.status).toBe(400);
		expect(await expired.json()).toMatchObject({ reason: "expired" });
		answers.confirmReader = { ok: true, value: { email: "a***@example.com" } };
		expect(
			await (await post("/newsletter/confirm", { token: CONFIRM })).json()
		).toEqual({ ok: true, email: "a***@example.com" });
		expect((await post("/newsletter/confirm", {})).status).toBe(400);
	});

	it("links a confirmed reader only for a signed-in member, with the same answer", async () => {
		answers.confirmReader = { ok: true, value: { email: "a***@example.com" } };
		const visitor = await post("/newsletter/confirm", { token: CONFIRM });
		const visitorBody = await visitor.text();
		expect(visitor.status).toBe(200);
		expect(called("linkConfirmedReader")).toHaveLength(0);

		// The stand-in answers nothing, as the real one does whether or not
		// it linked: the answer of the route cannot depend on it.
		signIn({ id: USER, email: "m@example.com" });
		const member = await post("/newsletter/confirm", { token: CONFIRM });
		expect(member.status).toBe(200);
		expect(await member.text()).toBe(visitorBody);
		expect(JSON.parse(visitorBody)).toEqual({
			ok: true,
			email: "a***@example.com",
		});
		// The account is the one of the session, never one the body names.
		expect(called("linkConfirmedReader").map((call) => call.args)).toEqual([
			[CONFIRM, USER],
		]);
	});

	it("links nothing for a link that did not confirm", async () => {
		signIn({ id: USER, email: "m@example.com" });
		answers.confirmReader = { ok: false, reason: "invalid" };
		const refused = await post("/newsletter/confirm", {
			token: CONFIRM,
			userId: "c00000000000000000000001",
		});
		expect(refused.status).toBe(400);
		expect(called("linkConfirmedReader")).toHaveLength(0);
	});

	it("takes a subscribe only as JSON, which a form on another site cannot send", async () => {
		answers.subscribeReader = { ok: true, value: { ok: true } };
		const body = JSON.stringify({ email: "a@example.com" });
		// What a page of another site can post from a visitor's browser
		// without asking first: a form, or text.
		const formTypes = [
			"text/plain",
			"application/x-www-form-urlencoded",
			"multipart/form-data; boundary=x",
			"application/jsonp",
		];
		for (const type of formTypes) {
			const response = await request("/newsletter/subscribe", {
				method: "POST",
				headers: { "Content-Type": type },
				body,
			});
			expect(response.status).toBe(415);
		}
		const untyped = await request("/newsletter/subscribe", {
			method: "POST",
			body,
		});
		expect(untyped.status).toBe(415);
		expect(called("subscribeReader")).toHaveLength(0);
		const typed = await post(
			"/newsletter/subscribe",
			{ email: "a@example.com" },
			{ "Content-Type": "application/json; charset=utf-8" }
		);
		expect(typed.status).toBe(200);
		expect(called("subscribeReader")).toHaveLength(1);
	});

	it("takes a confirm only as JSON too", async () => {
		answers.confirmReader = { ok: true, value: { email: "a***@example.com" } };
		const body = JSON.stringify({ token: CONFIRM });
		for (const type of ["text/plain", "application/x-www-form-urlencoded"]) {
			const response = await request("/newsletter/confirm", {
				method: "POST",
				headers: { "Content-Type": type },
				body,
			});
			expect(response.status).toBe(415);
		}
		expect(called("confirmReader")).toHaveLength(0);
		expect((await post("/newsletter/confirm", { token: CONFIRM })).status).toBe(
			200
		);
	});

	it("limits subscribes per visitor", async () => {
		answers.subscribeReader = { ok: true, value: { ok: true } };
		const headers = { "X-Forwarded-For": "203.0.113.9" };
		const statuses: number[] = [];
		for (let index = 0; index < 11; index++) {
			statuses.push(
				(
					await post(
						"/newsletter/subscribe",
						{ email: `r${index}@example.com` },
						headers
					)
				).status
			);
		}
		expect(statuses.filter((status) => status === 200)).toHaveLength(10);
		expect(statuses.at(-1)).toBe(429);
		expect(called("subscribeReader")).toHaveLength(10);
	});
});

describe("preferences and unsubscribe by link", () => {
	it("reads preferences with a token and changes them with a POST", async () => {
		answers.readerPreferences = {
			ok: true,
			value: {
				email: "a***@example.com",
				status: "active",
				weekly: true,
				daily: false,
				dailyAvailable: false,
			},
		};
		const read = await request("/newsletter/preferences?token=n1.m.x");
		expect(read.status).toBe(200);
		expect((await read.json()).email).toBe("a***@example.com");
		answers.updateReaderPreferences = answers.readerPreferences;
		await post("/newsletter/preferences", {
			token: MANAGE,
			weekly: false,
			daily: true,
		});
		expect(called("updateReaderPreferences")[0]?.args.slice(0, 2)).toEqual([
			MANAGE,
			{ weekly: false, daily: true },
		]);
		await post("/newsletter/preferences", {
			token: MANAGE,
			weekly: true,
			daily: false,
			forYou: true,
		});
		expect(called("updateReaderPreferences")[1]?.args[1]).toEqual({
			weekly: true,
			daily: false,
			forYou: true,
		});
		expect(
			(
				await post("/newsletter/preferences", {
					token: "n1.m.x",
					weekly: "yes",
				})
			).status
		).toBe(400);
		expect((await request("/newsletter/preferences")).status).toBe(400);
	});

	it("a GET of the unsubscribe route changes nothing, a POST unsubscribes", async () => {
		answers.unsubscribeStatus = {
			ok: true,
			value: { email: "a***@example.com", unsubscribed: false },
		};
		const read = await request("/newsletter/unsubscribe?token=n1.m.x");
		expect(await read.json()).toEqual({
			email: "a***@example.com",
			unsubscribed: false,
		});
		expect(called("unsubscribeReader")).toHaveLength(0);
		answers.unsubscribeReader = { ok: true, value: { unsubscribed: true } };
		const done = await post("/newsletter/unsubscribe", { token: "n1.m.x" });
		expect(await done.json()).toEqual({ ok: true, unsubscribed: true });
		await request("/newsletter/unsubscribe?token=n1.m.y", { method: "POST" });
		await request("/newsletter/unsubscribe", {
			method: "POST",
			headers: { "Content-Type": "application/x-www-form-urlencoded" },
			body: "token=n1.m.z",
		});
		expect(called("unsubscribeReader").map((call) => call.args[0])).toEqual([
			"n1.m.x",
			"n1.m.y",
			"n1.m.z",
		]);
	});

	it("never rate limits an unsubscribe", async () => {
		answers.unsubscribeReader = { ok: true, value: { unsubscribed: true } };
		for (let index = 0; index < 80; index++) {
			expect(
				(await post("/newsletter/unsubscribe", { token: "n1.m.x" })).status
			).toBe(200);
		}
	});
});

describe("member settings", () => {
	it("needs a session", async () => {
		expect((await request("/newsletter/me")).status).toBe(401);
		expect(
			(await request("/newsletter/me", { method: "PUT", body: "{}" })).status
		).toBe(401);
		expect(called("memberNewsletter")).toHaveLength(0);
	});

	it("reads and changes the member's own settings, and says when a plan is needed", async () => {
		signIn({ id: USER, email: "m@example.com" });
		answers.memberNewsletter = null;
		expect(await (await request("/newsletter/me")).json()).toEqual({
			preferences: null,
			dailyAvailable: false,
		});
		answers.updateMemberNewsletter = { ok: false, reason: "plan" };
		const put = (body: unknown, headers: Record<string, string> = {}) =>
			request("/newsletter/me", {
				method: "PUT",
				headers: { "Content-Type": "application/json", ...headers },
				body: JSON.stringify(body),
			});
		const refused = await put({ weekly: true, daily: true });
		expect(refused.status).toBe(402);
		expect(await refused.json()).toMatchObject({ reason: "plan" });
		expect(called("updateMemberNewsletter")[0]?.args.slice(0, 2)).toEqual([
			USER,
			{ weekly: true, daily: true },
		]);
		// A cookie request from a page of another site is refused.
		const foreign = await put(
			{ weekly: true, daily: false },
			{ Cookie: "session=1", Origin: "https://evil.example" }
		);
		expect(foreign.status).toBe(403);
		expect(called("updateMemberNewsletter")).toHaveLength(1);
	});
});

describe("archive", () => {
	it("validates the query and passes the signed-in account to an issue", async () => {
		answers.listPublicIssues = { issues: [], nextBefore: null };
		expect(
			(await request("/newsletter/issues?kind=weekly&limit=5")).status
		).toBe(200);
		expect(called("listPublicIssues")[0]?.args[0]).toEqual({
			kind: "weekly",
			limit: 5,
		});
		expect((await request("/newsletter/issues?limit=500")).status).toBe(400);
		expect((await request("/newsletter/issues?kind=monthly")).status).toBe(400);
		expect((await request("/newsletter/issues?before=yesterday")).status).toBe(
			400
		);
		answers.publicIssue = null;
		expect((await request("/newsletter/issues/weekly-2026-12-05")).status).toBe(
			404
		);
		signIn({ id: USER, email: "m@example.com" });
		answers.publicIssue = { slug: "daily-2026-12-05", locked: false };
		await request("/newsletter/issues/daily-2026-12-05");
		expect(called("publicIssue").at(-1)?.args.slice(0, 2)).toEqual([
			"daily-2026-12-05",
			USER,
		]);
	});
});
