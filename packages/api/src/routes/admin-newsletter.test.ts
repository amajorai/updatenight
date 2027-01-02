// The admin newsletter route: guard, overview, issues, test and stop.
import { beforeEach, describe, expect, it } from "bun:test";
import {
	ADMIN_EMAIL,
	answers,
	audits,
	BANNER,
	call,
	called,
	ISSUE_ID,
	issues,
	NewsletterSendError,
	NOT_A_TEST_RECIPIENT,
	nothingCalled,
	READER_ID,
	readers,
	resetAdminNewsletter,
	SENT_ID,
	TEST_RECIPIENT,
	UNKNOWN_ID,
} from "./admin-newsletter.fixtures.ts";

beforeEach(resetAdminNewsletter);

describe("admin newsletter guard", () => {
	const routes: [string, string, unknown?][] = [
		["GET", "/newsletter"],
		["GET", `/newsletter/issues/${ISSUE_ID}`],
		["PATCH", `/newsletter/issues/${ISSUE_ID}`, { subject: "x" }],
		["POST", "/newsletter/issues/draft", { kind: "weekly" }],
		["POST", `/newsletter/issues/${ISSUE_ID}/banner`],
		["POST", `/newsletter/issues/${ISSUE_ID}/test`],
		["POST", `/newsletter/issues/${ISSUE_ID}/halt`],
		["GET", "/newsletter/subscribers"],
		["GET", "/newsletter/subscribers.csv"],
		[
			"PATCH",
			`/newsletter/subscribers/${READER_ID}`,
			{ status: "unsubscribed" },
		],
		["POST", "/newsletter/import", { csv: "a@example.com", source: "admin" }],
		["POST", "/newsletter/import/waitlist"],
	];

	it("answers 401 without a session and 403 to users and editors", async () => {
		for (const [method, path, body] of routes) {
			expect((await call(path, { method, body, role: "" })).status).toBe(401);
			for (const role of ["user", "editor"]) {
				expect((await call(path, { method, body, role })).status).toBe(403);
			}
		}
		expect(nothingCalled()).toBe(true);
		expect(audits).toHaveLength(0);
		expect(readers[0]?.status).toBe("active");
	});
});

describe("overview and issues", () => {
	it("adds the automation and the next send times to the numbers", async () => {
		const response = await call("/newsletter");
		expect(response.status).toBe(200);
		const body = (await response.json()) as Record<string, unknown>;
		expect(body.counts).toEqual({ active: 3 });
		expect(body.automation).toEqual({ enabled: false, sendBlockedBy: ["off"] });
		expect(body.next).toEqual({
			weekly: "2026-12-12T02:00:00.000Z",
			daily: "2026-12-05T12:00:00.000Z",
		});
	});

	it("answers an issue with its preview html, 404 for a bad or unknown id", async () => {
		const response = await call(`/newsletter/issues/${ISSUE_ID}`);
		expect(response.status).toBe(200);
		expect(((await response.json()) as { html: string }).html).toBe(
			`<html>${ISSUE_ID}</html>`
		);
		expect((await call("/newsletter/issues/nope")).status).toBe(404);
		expect((await call(`/newsletter/issues/${UNKNOWN_ID}`)).status).toBe(404);
	});

	it("edits a draft: trims, keeps paragraphs, records the admin", async () => {
		const response = await call(`/newsletter/issues/${ISSUE_ID}`, {
			method: "PATCH",
			body: { subject: "  Six tools  ", intro: "One.\r\n\r\nTwo. " },
		});
		expect(response.status).toBe(200);
		expect(issues[0]).toMatchObject({
			"content.subject": "Six tools",
			"content.intro": "One.\n\nTwo.",
			editedBy: "u1",
		});
		expect(issues[0]?.["content.preheader"]).toBeUndefined();
		expect(audits).toEqual([
			{
				actorId: "u1",
				action: "newsletter.issue.edit",
				targetId: ISSUE_ID,
				meta: { fields: ["subject", "intro"] },
			},
		]);
	});

	it("refuses an edit of a sent issue, and 404 for an unknown one", async () => {
		const body = { subject: "Late" };
		expect(
			(await call(`/newsletter/issues/${SENT_ID}`, { method: "PATCH", body }))
				.status
		).toBe(409);
		expect(
			(
				await call(`/newsletter/issues/${UNKNOWN_ID}`, {
					method: "PATCH",
					body,
				})
			).status
		).toBe(404);
		expect(issues[1]?.["content.subject"]).toBeUndefined();
	});

	it("refuses a subject with a line break, too long words and empty edits", async () => {
		const patch = (body: unknown) =>
			call(`/newsletter/issues/${ISSUE_ID}`, { method: "PATCH", body });
		expect((await patch({ subject: "Hi\r\nBcc: x@example.net" })).status).toBe(
			400
		);
		expect((await patch({ preheader: "a\tb" })).status).toBe(400);
		expect((await patch({ subject: "x".repeat(151) })).status).toBe(400);
		expect((await patch({ intro: "x".repeat(1501) })).status).toBe(400);
		expect((await patch({ subject: "   " })).status).toBe(400);
		expect((await patch({})).status).toBe(400);
		expect((await patch({ subject: "Ok", status: "sent" })).status).toBe(400);
		expect(audits).toHaveLength(0);
	});

	it("makes or rebuilds the draft of the next send", async () => {
		const response = await call("/newsletter/issues/draft", {
			method: "POST",
			body: { kind: "daily", replace: true },
		});
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			issueId: ISSUE_ID,
			status: "made",
		});
		expect(called("ensureIssueDraft")).toEqual([
			"daily",
			{ replaceDraft: true },
		]);
		expect(audits[0]?.action).toBe("newsletter.issue.rebuild");
		// The draft is there even though its banner failed here.
		expect(called("makeFirstBanner")).toEqual([ISSUE_ID, { waitMs: 20_000 }]);
		const bad = await call("/newsletter/issues/draft", {
			method: "POST",
			body: { kind: "monthly" },
		});
		expect(bad.status).toBe(400);
	});
});

describe("the banner", () => {
	const again = (id: string) =>
		call(`/newsletter/issues/${id}/banner`, { method: "POST" });

	it("makes another one for a draft and records it", async () => {
		const response = await again(ISSUE_ID);
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ banner: BANNER });
		expect(called("makeBannerAgain")).toEqual([ISSUE_ID]);
		expect(audits[0]?.action).toBe("newsletter.issue.banner");
	});

	it("says why there is no new one, and records nothing", async () => {
		answers.banner = { status: "kept" };
		const kept = await again(SENT_ID);
		expect(kept.status).toBe(409);
		expect((await kept.json()).error).toContain("Only a draft");
		answers.banner = { reason: "no picture bucket is set", status: "failed" };
		const failed = await again(ISSUE_ID);
		expect(failed.status).toBe(503);
		expect((await failed.json()).error).toContain("no picture bucket is set");
		answers.banner = { status: "missing" };
		expect((await again(UNKNOWN_ID)).status).toBe(404);
		expect((await again("no-id")).status).toBe(404);
		expect(audits).toHaveLength(0);
	});
});

describe("test and stop", () => {
	it("sends the test to the signed-in admin when no address is named", async () => {
		const response = await call(`/newsletter/issues/${ISSUE_ID}/test`, {
			method: "POST",
		});
		expect(response.status).toBe(200);
		expect(called("sendIssueTest")).toEqual([ISSUE_ID, ADMIN_EMAIL]);
		expect(audits[0]?.meta).toEqual({ to: "admin" });
		expect(JSON.stringify(audits)).not.toContain(ADMIN_EMAIL);
	});

	it("sends the test to an address of the internal test list", async () => {
		const response = await call(`/newsletter/issues/${ISSUE_ID}/test`, {
			method: "POST",
			body: { to: TEST_RECIPIENT },
		});
		expect(response.status).toBe(200);
		expect(called("sendIssueTest")).toEqual([ISSUE_ID, TEST_RECIPIENT]);
		expect(audits[0]?.meta).toEqual({ to: "internal" });
		expect(JSON.stringify(audits)).not.toContain(TEST_RECIPIENT);
	});

	it("refuses any other address taken from the request", async () => {
		const response = await call(`/newsletter/issues/${ISSUE_ID}/test`, {
			method: "POST",
			body: { to: "someone@example.org" },
		});
		expect(response.status).toBe(409);
		expect(await response.json()).toEqual({ error: NOT_A_TEST_RECIPIENT });
		expect(called("sendIssueTest")).toBeUndefined();
		expect(audits).toHaveLength(0);
		const bad = await call(`/newsletter/issues/${ISSUE_ID}/test`, {
			method: "POST",
			body: { to: TEST_RECIPIENT, cc: ADMIN_EMAIL },
		});
		expect(bad.status).toBe(400);
		expect(called("sendIssueTest")).toBeUndefined();
	});

	it("answers a send error with 409 and its plain message", async () => {
		answers.testError = new NewsletterSendError(
			"No provider key is set on the server"
		);
		const response = await call(`/newsletter/issues/${ISSUE_ID}/test`, {
			method: "POST",
		});
		expect(response.status).toBe(409);
		expect(await response.json()).toEqual({
			error: "No provider key is set on the server",
		});
		expect(audits).toHaveLength(0);
	});

	it("has no route that sends an issue to readers by hand", async () => {
		// Readers get an issue only from the schedule (scheduler.ts).
		for (const id of [ISSUE_ID, UNKNOWN_ID]) {
			const response = await call(`/newsletter/issues/${id}/send`, {
				method: "POST",
			});
			expect(response.status).toBe(404);
		}
		expect(called("startIssueSend")).toBeUndefined();
		expect(audits).toHaveLength(0);
	});

	it("stops an issue that is going out, 409 when it is not", async () => {
		const stopped = await call(`/newsletter/issues/${SENT_ID}/halt`, {
			method: "POST",
		});
		expect(stopped.status).toBe(200);
		expect(called("haltIssue")).toEqual([SENT_ID, "stopped by an admin"]);
		answers.halt = false;
		const idle = await call(`/newsletter/issues/${SENT_ID}/halt`, {
			method: "POST",
		});
		expect(idle.status).toBe(409);
	});
});
