import { describe, expect, test } from "bun:test";
import type {
	IssueSummary,
	SubscriberPreferences,
} from "@updatenight/types/newsletter";
import { fakeFetch } from "../testing/fake-fetch";
import {
	confirmSubscription,
	getMyNewsletter,
	getPreferences,
	getUnsubscribe,
	issuesPath,
	listIssues,
	type NewsletterFailure,
	readIssuePage,
	readMyNewsletter,
	readPreferences,
	saveMyNewsletter,
	savePreferences,
	subscribe,
	unsubscribe,
} from "./newsletter";

const SERVER = "https://api.example.test";
const TOKEN = "tok/en+with=odd&chars";
const { answer, calls } = fakeFetch({ serverUrl: SERVER });

const PREFERENCES: SubscriberPreferences = {
	email: "j***@example.com",
	status: "active",
	weekly: true,
	daily: false,
	dailyAvailable: false,
};

const ISSUE: IssueSummary = {
	id: "i1",
	kind: "weekly",
	periodKey: "2026-12-05",
	preheader: "Three tools and a model release.",
	sentAt: "2026-12-05T02:00:00.000Z",
	slug: "weekly-2026-12-05",
	status: "sent",
	subject: "Amazon went open",
};

function errorAnswer(status: number, reason?: string): Response {
	return Response.json({ error: "no", reason }, { status });
}

describe("newsletter API client", () => {
	test("subscribe posts the address and the form it came from, without cookies", async () => {
		answer(() => Response.json({ ok: true }));

		expect(await subscribe("ada@example.com", "home-rail")).toEqual({
			ok: true,
			data: true,
		});
		expect(calls[0]?.url).toBe(`${SERVER}/api/newsletter/subscribe`);
		expect(calls[0]?.init?.method).toBe("POST");
		expect(calls[0]?.init?.body).toBe(
			JSON.stringify({ email: "ada@example.com", source: "home-rail" })
		);
		expect(calls[0]?.init?.credentials).toBe("omit");
		expect(calls[0]?.init?.referrerPolicy).toBe("no-referrer");
		// The server takes a signup only as JSON (415 otherwise).
		expect(new Headers(calls[0]?.init?.headers).get("content-type")).toBe(
			"application/json"
		);
	});

	test("each failing answer becomes the reason the page shows", async () => {
		const cases: [Response, NewsletterFailure][] = [
			[errorAnswer(400), "invalid"],
			[errorAnswer(400, "invalid"), "invalid"],
			[errorAnswer(400, "expired"), "expired"],
			[new Response("not json", { status: 400 }), "invalid"],
			[errorAnswer(401), "signed-out"],
			[errorAnswer(402, "plan"), "plan"],
			[errorAnswer(404), "not-found"],
			[errorAnswer(415), "unsupported"],
			[errorAnswer(429), "rate-limited"],
			[errorAnswer(503, "unavailable"), "unavailable"],
			[errorAnswer(500), "error"],
		];
		for (const [response, reason] of cases) {
			answer(() => response.clone());
			expect(await subscribe("ada@example.com", "newsletter-page")).toEqual({
				ok: false,
				reason,
			});
		}
	});

	test("no answer at all reads as unavailable, a bad shape as an error", async () => {
		answer(() => {
			throw new TypeError("Failed to fetch");
		});
		expect(await unsubscribe("t")).toEqual({
			ok: false,
			reason: "unavailable",
		});

		answer(() => Response.json({ ok: false }));
		expect(await unsubscribe("t")).toEqual({ ok: false, reason: "error" });

		answer(() => new Response("<html>", { status: 200 }));
		expect(await unsubscribe("t")).toEqual({ ok: false, reason: "error" });
	});

	test("an unsubscribe link with nothing stored reads as unsubscribed without an address", async () => {
		answer(() => Response.json({ email: null, unsubscribed: true }));
		expect(await getUnsubscribe(TOKEN)).toEqual({
			ok: true,
			data: { email: "", unsubscribed: true },
		});

		answer(() => Response.json({ unsubscribed: true }));
		expect(await getUnsubscribe(TOKEN)).toEqual({ ok: false, reason: "error" });
	});

	test("token calls put the token in the body or an encoded query, never with cookies", async () => {
		answer((url) => {
			if (url.includes("/unsubscribe?")) {
				return Response.json({
					email: "j***@example.com",
					unsubscribed: false,
				});
			}
			if (url.includes("/confirm")) {
				return Response.json({ ok: true, email: "j***@example.com" });
			}
			if (url.endsWith("/unsubscribe")) {
				return Response.json({ ok: true, unsubscribed: true });
			}
			return Response.json(PREFERENCES);
		});

		expect(await confirmSubscription(TOKEN)).toEqual({
			ok: true,
			data: { email: "j***@example.com" },
		});
		expect(await getPreferences(TOKEN)).toEqual({
			ok: true,
			data: PREFERENCES,
		});
		await savePreferences(TOKEN, { weekly: false, daily: true });
		expect(await getUnsubscribe(TOKEN)).toEqual({
			ok: true,
			data: { email: "j***@example.com", unsubscribed: false },
		});
		expect(await unsubscribe(TOKEN)).toEqual({ ok: true, data: true });

		const encoded = encodeURIComponent(TOKEN);
		expect(calls.map((call) => call.url)).toEqual([
			`${SERVER}/api/newsletter/confirm`,
			`${SERVER}/api/newsletter/preferences?token=${encoded}`,
			`${SERVER}/api/newsletter/preferences`,
			`${SERVER}/api/newsletter/unsubscribe?token=${encoded}`,
			`${SERVER}/api/newsletter/unsubscribe`,
		]);
		expect(calls[0]?.init?.body).toBe(JSON.stringify({ token: TOKEN }));
		expect(calls[2]?.init?.body).toBe(
			JSON.stringify({ token: TOKEN, weekly: false, daily: true })
		);
		expect(calls[4]?.init?.body).toBe(JSON.stringify({ token: TOKEN }));
		for (const call of calls) {
			expect(call.init?.credentials).toBe("omit");
			expect(call.init?.referrerPolicy).toBe("no-referrer");
		}
	});

	test("member calls send the session cookie", async () => {
		answer((_url, init) =>
			init?.method === "PUT"
				? Response.json({ preferences: PREFERENCES, confirmationSent: true })
				: Response.json({ preferences: null, dailyAvailable: true })
		);

		expect(await getMyNewsletter()).toEqual({
			ok: true,
			data: { preferences: null, dailyAvailable: true },
		});
		expect(await saveMyNewsletter({ weekly: true, daily: false })).toEqual({
			ok: true,
			data: { preferences: PREFERENCES, confirmationSent: true },
		});
		expect(calls[1]?.init?.method).toBe("PUT");
		expect(calls[1]?.init?.body).toBe(
			JSON.stringify({ weekly: true, daily: false })
		);
		for (const call of calls) {
			expect(call.url).toBe(`${SERVER}/api/newsletter/me`);
			expect(call.init?.credentials).toBe("include");
		}
	});

	test("in the browser, member calls go through the site's own /api so the session cookie is sent", async () => {
		// The session cookie lives on the web host only; the API host never
		// sees it, so a member call there would always read as signed out.
		const site = "https://site.example.test";
		Reflect.set(globalThis, "window", { location: { origin: site } });
		try {
			answer(() => Response.json({ preferences: null, dailyAvailable: true }));
			await getMyNewsletter();
			await getPreferences(TOKEN);
			expect(calls[0]?.url).toBe(`${site}/api/newsletter/me`);
			expect(calls[1]?.url).toBe(
				`${SERVER}/api/newsletter/preferences?token=${encodeURIComponent(TOKEN)}`
			);
		} finally {
			Reflect.deleteProperty(globalThis, "window");
		}
	});

	test("a signed-in member confirms through the site's own /api with the session, a visitor without it", async () => {
		// The server links the reader to the account of the session, so the
		// confirm of a member must carry the cookie; it still sends no referrer.
		const site = "https://site.example.test";
		Reflect.set(globalThis, "window", { location: { origin: site } });
		try {
			answer(() => Response.json({ ok: true, email: "j***@example.com" }));
			const confirmed = { ok: true, data: { email: "j***@example.com" } };
			expect(await confirmSubscription(TOKEN, true)).toEqual(confirmed);
			expect(await confirmSubscription(TOKEN)).toEqual(confirmed);
			expect(calls[0]?.url).toBe(`${site}/api/newsletter/confirm`);
			expect(calls[0]?.init?.credentials).toBe("include");
			expect(calls[1]?.url).toBe(`${SERVER}/api/newsletter/confirm`);
			expect(calls[1]?.init?.credentials).toBe("omit");
			for (const call of calls) {
				expect(call.init?.method).toBe("POST");
				expect(call.init?.body).toBe(JSON.stringify({ token: TOKEN }));
				expect(call.init?.referrerPolicy).toBe("no-referrer");
			}
		} finally {
			Reflect.deleteProperty(globalThis, "window");
		}
	});

	test("a save that only sent a confirmation email has no preferences", async () => {
		answer(() => Response.json({ preferences: null, confirmationSent: true }));
		expect(await saveMyNewsletter({ weekly: true, daily: false })).toEqual({
			ok: true,
			data: { preferences: null, confirmationSent: true },
		});
	});

	test("the daily digest without a paid plan reads as a plan failure", async () => {
		answer(() => errorAnswer(402, "plan"));
		expect(await saveMyNewsletter({ weekly: true, daily: true })).toEqual({
			ok: false,
			reason: "plan",
		});
	});

	test("a member's save turned away for too many tries reads as rate-limited, not as saved", async () => {
		// The server counts a save that turns the weekly digest on like a
		// signup, per network address, and answers 429 past the limit.
		answer(() =>
			Response.json(
				{ error: "Too many requests. Try again later." },
				{ status: 429 }
			)
		);
		expect(await saveMyNewsletter({ weekly: true, daily: false })).toEqual({
			ok: false,
			reason: "rate-limited",
		});
	});

	test("listIssues asks for a page of the archive and reads it", async () => {
		answer(() =>
			Response.json({
				issues: [ISSUE, { id: 3 }],
				nextBefore: "2026-11-28T02:00:00.000Z",
			})
		);

		expect(
			await listIssues({ kind: "weekly", before: "2026-12-01T00:00:00.000Z" })
		).toEqual({
			ok: true,
			data: { issues: [ISSUE], nextBefore: "2026-11-28T02:00:00.000Z" },
		});
		expect(calls[0]?.url).toBe(
			`${SERVER}/api/newsletter/issues?kind=weekly&before=2026-12-01T00%3A00%3A00.000Z&limit=20`
		);
	});
});

describe("issuesPath", () => {
	test("leaves out what is not set and keeps the limit from 1 to 50", () => {
		expect(issuesPath()).toBe("/issues");
		expect(issuesPath({ kind: "daily" })).toBe("/issues?kind=daily");
		expect(issuesPath({ before: null, limit: 0 })).toBe("/issues?limit=1");
		expect(issuesPath({ limit: 500 })).toBe("/issues?limit=50");
		expect(issuesPath({ limit: 7.9 })).toBe("/issues?limit=7");
	});
});

describe("answer readers", () => {
	test("preferences need every field and a known status", () => {
		expect(readPreferences(PREFERENCES)).toEqual(PREFERENCES);
		expect(readPreferences({ ...PREFERENCES, status: "gone" })).toBeNull();
		expect(readPreferences({ ...PREFERENCES, daily: "yes" })).toBeNull();
		expect(readPreferences(null)).toBeNull();
	});

	test("For You is read and sent only when the server names it", async () => {
		expect(readPreferences({ ...PREFERENCES, forYou: false })).toEqual({
			...PREFERENCES,
			forYou: false,
		});
		expect(readPreferences({ ...PREFERENCES, forYou: "yes" })).toEqual(
			PREFERENCES
		);
		answer(() => Response.json(PREFERENCES));
		await savePreferences(TOKEN, { weekly: true, daily: false, forYou: true });
		expect(JSON.parse(String(calls.at(-1)?.init?.body))).toEqual({
			token: TOKEN,
			weekly: true,
			daily: false,
			forYou: true,
		});
	});

	test("an archive page keeps the issues it can read and a missing cursor is null", () => {
		expect(
			readIssuePage({ issues: [ISSUE, { ...ISSUE, kind: "monthly" }] })
		).toEqual({ issues: [ISSUE], nextBefore: null });
		expect(readIssuePage({ issues: "none" })).toBeNull();
		expect(
			readIssuePage({ issues: [{ ...ISSUE, preheader: undefined, sentAt: 5 }] })
		).toEqual({
			issues: [{ ...ISSUE, preheader: "", sentAt: null }],
			nextBefore: null,
		});
	});

	test("an issue keeps its banner, and one the page cannot show is left out", () => {
		const banner = {
			alt: "Weekly digest, 5 December 2026.",
			height: 630,
			url: "https://pictures.example.com/newsletter/weekly-1.jpg",
			width: 1200,
		};
		const read = (value: unknown) =>
			readIssuePage({ issues: [{ ...ISSUE, banner: value }] })?.issues;
		expect(read(banner)).toEqual([{ ...ISSUE, banner }]);
		expect(read({ ...banner, take: 2 })).toEqual([{ ...ISSUE, banner }]);
		for (const broken of [
			null,
			"https://pictures.example.com/1.jpg",
			{ ...banner, url: "javascript:alert(1)" },
			{ ...banner, width: "1200" },
		]) {
			expect(read(broken)).toEqual([ISSUE]);
		}
	});

	test("the member settings accept no subscription but not a broken one", () => {
		expect(
			readMyNewsletter({ preferences: null, dailyAvailable: false })
		).toEqual({ preferences: null, dailyAvailable: false });
		expect(
			readMyNewsletter({ preferences: PREFERENCES, dailyAvailable: false })
		).toEqual({ preferences: PREFERENCES, dailyAvailable: false });
		expect(
			readMyNewsletter({ preferences: { email: 1 }, dailyAvailable: false })
		).toBeNull();
		expect(readMyNewsletter({ preferences: null })).toBeNull();
	});
});
