import {
	afterAll,
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
} from "bun:test";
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
	signIn,
	USER,
} from "./newsletter.fixtures.ts";

const SWITCH = "NEWSLETTER_PUBLIC_ENABLED";
const CONFIRM = signConfirmToken(KEYS, {
	now: new Date(),
	subscriberId: READER,
});
const MANAGE = signManageToken(KEYS, { subscriberId: READER });
const MEMBER = {
	id: USER,
	email: "member@example.com",
	emailVerified: true,
	name: "Member",
};

/** Every route that takes a signup or serves the archive, with its stand-in. */
const GATED: {
	name: string;
	send: () => Response | Promise<Response>;
	standIn: string;
}[] = [
	{
		name: "POST /subscribe",
		standIn: "subscribeReader",
		send: () => post("/newsletter/subscribe", { email: "a@example.com" }),
	},
	{
		name: "POST /confirm",
		standIn: "confirmReader",
		send: () => post("/newsletter/confirm", { token: CONFIRM }),
	},
	{
		name: "POST /preferences",
		standIn: "updateReaderPreferences",
		send: () =>
			post("/newsletter/preferences", {
				token: MANAGE,
				weekly: true,
				daily: false,
			}),
	},
	{
		name: "GET /me",
		standIn: "memberNewsletter",
		send: () => request("/newsletter/me"),
	},
	{
		name: "PUT /me",
		standIn: "updateMemberNewsletter",
		send: () =>
			request("/newsletter/me", {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ weekly: true, daily: false }),
			}),
	},
	{
		name: "GET /issues",
		standIn: "listPublicIssues",
		send: () => request("/newsletter/issues"),
	},
	{
		name: "GET /issues/:slug",
		standIn: "publicIssue",
		send: () => request("/newsletter/issues/weekly-2026-12-05"),
	},
];

const original = process.env[SWITCH];

beforeEach(() => {
	resetRoutes();
	signIn(MEMBER);
	delete process.env[SWITCH];
});
/** Puts the switch back as the fixtures set it, for the next test and file. */
function putBack(): void {
	if (original === undefined) {
		delete process.env[SWITCH];
	} else {
		process.env[SWITCH] = original;
	}
}
afterEach(putBack);
afterAll(putBack);

describe("while the newsletter is not public", () => {
	for (const route of GATED) {
		it(`${route.name} answers 404 and runs nothing`, async () => {
			const response = await route.send();
			expect(response.status).toBe(404);
			expect(await response.json()).toEqual({ error: "Not found" });
			expect(called(route.standIn)).toHaveLength(0);
		});
	}

	it("any value but true keeps it off", async () => {
		for (const value of ["", "1", "yes", "TRUE", "false"]) {
			process.env[SWITCH] = value;
			const response = await post("/newsletter/subscribe", {
				email: "a@example.com",
			});
			expect(response.status).toBe(404);
		}
		expect(called("subscribeReader")).toHaveLength(0);
	});

	it("the unsubscribe page can still read and unsubscribe", async () => {
		answers.unsubscribeStatus = {
			ok: true,
			value: { email: "a***@example.com", unsubscribed: false },
		};
		const read = await request(`/newsletter/unsubscribe?token=${MANAGE}`);
		expect(read.status).toBe(200);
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
		const settings = await request(`/newsletter/preferences?token=${MANAGE}`);
		expect(settings.status).toBe(200);
		answers.unsubscribeReader = { ok: true, value: { unsubscribed: true } };
		const done = await post("/newsletter/unsubscribe", { token: MANAGE });
		expect(await done.json()).toEqual({ ok: true, unsubscribed: true });
		expect(called("unsubscribeReader")).toHaveLength(1);
	});

	it("the one-click unsubscribe of a mail (List-Unsubscribe-Post) still works", async () => {
		const page = await request(`/newsletter/u/${MANAGE}`);
		expect(page.status).toBe(302);
		expect(page.headers.get("location")).toContain(
			"/newsletter/unsubscribe?token="
		);
		answers.unsubscribeReader = { ok: true, value: { unsubscribed: true } };
		const oneClick = await request(`/newsletter/u/${MANAGE}`, {
			method: "POST",
			headers: { "Content-Type": "application/x-www-form-urlencoded" },
			body: "List-Unsubscribe=One-Click",
		});
		expect(oneClick.status).toBe(200);
		expect(called("unsubscribeReader")[0]?.args[0]).toBe(MANAGE);
	});
});

describe("once the newsletter is public", () => {
	it("every gated route is served", async () => {
		process.env[SWITCH] = "true";
		answers.subscribeReader = { ok: true, value: { ok: true } };
		answers.confirmReader = { ok: true, value: { email: "a***@example.com" } };
		answers.updateReaderPreferences = {
			ok: true,
			value: {
				email: "a***@example.com",
				status: "active",
				weekly: true,
				daily: false,
				dailyAvailable: false,
			},
		};
		answers.memberNewsletter = null;
		answers.updateMemberNewsletter = {
			ok: true,
			value: { preferences: null, confirmationSent: true },
		};
		answers.listPublicIssues = { issues: [], nextBefore: null };
		answers.publicIssue = null;
		for (const route of GATED) {
			const response = await route.send();
			// The one issue asked for does not exist: a 404 from the route
			// itself, after it ran.
			if (route.standIn !== "publicIssue") {
				expect(response.status).toBe(200);
			}
			expect(called(route.standIn)).toHaveLength(1);
		}
	});
});
