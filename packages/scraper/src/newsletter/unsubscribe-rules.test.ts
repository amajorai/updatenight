// Rule A4 (RFC 8058) over every email the list sends: the digest of each
// kind, the admin's test email and the confirmation email. One test for
// each part of the rule.
import "./select-test-env.ts";
import { describe, expect, it, mock } from "bun:test";
import {
	NEWSLETTER_PUBLIC_ENV,
	newsletterPublicEnabled,
} from "@updatenight/config/newsletter";
import type { NewsletterKind } from "@updatenight/types/newsletter";
import { confirmationMessage } from "./confirm-email.ts";
import { importWrites, planSubscriberImport } from "./import-rows.ts";
import { listHeaderFault, ONE_CLICK_POST } from "./list-headers.ts";
import type { NewsletterMessage } from "./provider.ts";
import { runIssueSend } from "./send-loop.ts";
import {
	KEYS,
	KeyedProvider,
	MemorySendStore,
	NOW,
	SETTINGS,
	TestClock,
	TOKEN_SECRET,
} from "./send-store.fixtures.ts";
import { sendIssueTest } from "./test-send.ts";

// These tests cover the daily digest as it works once a paid plan sells it
// (DAILY_DIGEST_SOLD). Bun runs each test file on its own (--isolate).
mock.module("@updatenight/config/newsletter", () => ({
	NEWSLETTER_PUBLIC_ENV,
	newsletterPublicEnabled,
	DAILY_DIGEST_SOLD: true,
}));

const ENV = {
	NODE_ENV: "test",
	NEWSLETTER_TOKEN_SECRET: TOKEN_SECRET,
	NEWSLETTER_USESEND_API_KEY: "us_test",
};
const PAID_USER = "c00000000000000000000001";
const UNSUBSCRIBE_PAGE = `${SETTINGS.siteUrl}/newsletter/unsubscribe?token=`;
const ONE_CLICK = `<${SETTINGS.apiUrl}/api/newsletter/u/`;

/** Sends an issue of a kind to one active reader; answers what was sent. */
async function digestEmail(kind: NewsletterKind): Promise<NewsletterMessage> {
	const store = new MemorySendStore();
	const issue = store.addIssue(kind, "sending");
	store.addReader({ daily: true, userId: PAID_USER });
	store.plans.set(PAID_USER, { status: "active", tier: "pro" });
	const provider = new KeyedProvider();
	const clock = new TestClock(NOW);
	await runIssueSend(issue.id, {
		store,
		provider,
		keys: KEYS,
		settings: SETTINGS,
		clock: clock.now,
		sleep: clock.sleep,
		log: () => undefined,
	});
	const [message] = [...provider.delivered.values()];
	if (!message) {
		throw new Error(`no ${kind} email was sent`);
	}
	return message;
}

async function testEmail(): Promise<NewsletterMessage> {
	const store = new MemorySendStore();
	const issue = store.addIssue("weekly", "draft");
	const provider = new KeyedProvider();
	await sendIssueTest(issue.id, "admin@example.com", {
		env: ENV,
		provider,
		store,
	});
	const [message] = [...provider.delivered.values()];
	if (!message) {
		throw new Error("no test email was sent");
	}
	return message;
}

function confirmEmail(): Promise<NewsletterMessage> {
	return confirmationMessage({
		keys: KEYS,
		now: NOW,
		settings: SETTINGS,
		subscriberId: "b00000000000000000000001",
		to: "new.reader@example.com",
	});
}

/** Every email of the list, by name. */
async function everyEmail(): Promise<[string, NewsletterMessage][]> {
	return [
		["weekly digest", await digestEmail("weekly")],
		["daily digest", await digestEmail("daily")],
		["test email", await testEmail()],
		["confirmation email", await confirmEmail()],
	];
}

describe("RFC 8058 on every email", () => {
	it("has List-Unsubscribe with an https address and the one-click post", async () => {
		for (const [name, message] of await everyEmail()) {
			expect({ name, fault: listHeaderFault(message.headers) }).toEqual({
				name,
				fault: null,
			});
			expect(message.headers["List-Unsubscribe"]).toStartWith(ONE_CLICK);
			expect(message.headers["List-Unsubscribe"]).toStartWith("<https://");
			expect(message.headers["List-Unsubscribe-Post"]).toBe(ONE_CLICK_POST);
		}
	});

	it("has an unsubscribe link in the footer, in the html and the text", async () => {
		for (const [name, message] of await everyEmail()) {
			const html = message.html.replaceAll("&amp;", "&");
			expect({ name, html: html.includes(UNSUBSCRIBE_PAGE) }).toEqual({
				name,
				html: true,
			});
			expect({ name, text: message.text.includes(UNSUBSCRIBE_PAGE) }).toEqual({
				name,
				text: true,
			});
			// The link is in the footer: after the last story, near the end.
			const footer = html.slice(html.lastIndexOf(UNSUBSCRIBE_PAGE));
			expect(footer.length).toBeLessThan(html.length / 2);
		}
	});

	it("never mails an unsubscribed or bounced reader, imported ones included", async () => {
		const store = new MemorySendStore();
		const issue = store.addIssue("weekly", "sending");
		const active = store.addReader({});
		for (const status of ["unsubscribed", "bounced", "complained"] as const) {
			store.addReader({ status });
		}
		// A reader Substack had stopped mailing, as an import stores them.
		const plan = planSubscriberImport([
			{ email: "left.on.substack@example.com", disabled: true },
		]);
		const [imported] = importWrites(plan, new Map(), {
			dryRun: false,
			mail: "confirm",
			now: NOW,
			source: "substack",
		}).inserts;
		expect(imported).toMatchObject({
			status: "unsubscribed",
			weekly: false,
			confirmRefusedAt: NOW,
		});
		expect(imported).not.toHaveProperty("importConfirmQueuedAt");
		const fromImport = store.addReader({
			status: imported?.status,
			weekly: imported?.weekly,
		});
		fromImport.email = imported?.email ?? "";
		// One more reader who bounces while the send is under way.
		const bouncesLater = store.addReader({});
		const provider = new KeyedProvider();
		const clock = new TestClock(NOW);
		store.afterSent = () => {
			bouncesLater.status = "bounced";
		};
		const result = await runIssueSend(issue.id, {
			store,
			provider,
			keys: KEYS,
			settings: SETTINGS,
			clock: clock.now,
			sleep: clock.sleep,
			log: () => undefined,
		});
		expect([...provider.delivered.values()].map((mail) => mail.to)).toEqual([
			active.email,
		]);
		expect(result).toMatchObject({ sent: 1, dropped: 1 });
	});
});
