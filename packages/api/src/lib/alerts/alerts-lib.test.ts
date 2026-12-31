import { describe, expect, it } from "bun:test";
import {
	alertsOn,
	availableAlertTypes,
	emailAlertsConfig,
	jobMailsOn,
	telegramAlertsConfig,
	webPushConfig,
} from "./config.ts";
import { firstInWindow } from "./events.ts";
import { buildAlert, snippet } from "./messages.ts";
import {
	applyTypePatch,
	emailChoice,
	readEmailTypePatch,
	readTypePatch,
	typeChoice,
	wantsType,
} from "./prefs.ts";
import { pushPayload, readEndpoint, readPushSubscription } from "./push.ts";
import { mailWarning, telegramWebhookTarget } from "./server.ts";

const TELEGRAM_ENV = {
	BETTER_AUTH_URL: "https://api.updatenight.com/",
	TELEGRAM_ALERTS_ENABLED: "true",
	TELEGRAM_BOT_TOKEN: "123:abc",
	TELEGRAM_BOT_USERNAME: "@UpdateNightBot",
	TELEGRAM_WEBHOOK_SECRET: "s".repeat(32),
};
const PUSH_ENV = {
	SITE_URL: "https://updatenight.com/",
	VAPID_PRIVATE_KEY: "private",
	VAPID_PUBLIC_KEY: "public",
	VAPID_SUBJECT: "mailto:hello@updatenight.com",
	WEB_PUSH_ENABLED: "true",
};

describe("alert switches", () => {
	it("are off by default", () => {
		expect(telegramAlertsConfig({})).toBeNull();
		expect(webPushConfig({})).toBeNull();
		expect(alertsOn({})).toBe(false);
	});

	it("turn Telegram on only with every key", () => {
		expect(telegramAlertsConfig(TELEGRAM_ENV)).toEqual({
			bot: "UpdateNightBot",
			publicApiUrl: "https://api.updatenight.com",
			setWebhook: false,
			siteUrl: "https://updatenight.com",
			token: "123:abc",
			webhookSecret: "s".repeat(32),
		});
		for (const name of [
			"TELEGRAM_BOT_TOKEN",
			"TELEGRAM_BOT_USERNAME",
			"TELEGRAM_WEBHOOK_SECRET",
		]) {
			expect(telegramAlertsConfig({ ...TELEGRAM_ENV, [name]: "" })).toBeNull();
		}
		expect(
			telegramAlertsConfig({ ...TELEGRAM_ENV, TELEGRAM_ALERTS_ENABLED: "1" })
		).toBeNull();
		expect(
			telegramAlertsConfig({
				...TELEGRAM_ENV,
				TELEGRAM_WEBHOOK_SECRET: "short",
			})
		).toBeNull();
		expect(
			telegramAlertsConfig({ ...TELEGRAM_ENV, TELEGRAM_BOT_USERNAME: "a b" })
		).toBeNull();
	});

	it("leave the bot's webhook alone unless TELEGRAM_SET_WEBHOOK is 1", () => {
		const relayed = telegramAlertsConfig(TELEGRAM_ENV);
		expect(relayed?.setWebhook).toBe(false);
		expect(telegramWebhookTarget(relayed)).toBeNull();
		expect(
			telegramWebhookTarget(
				telegramAlertsConfig({ ...TELEGRAM_ENV, TELEGRAM_SET_WEBHOOK: "0" })
			)
		).toBeNull();
		expect(
			telegramWebhookTarget(
				telegramAlertsConfig({ ...TELEGRAM_ENV, TELEGRAM_SET_WEBHOOK: "1" })
			)
		).toBe("https://api.updatenight.com/api/alerts/telegram/webhook");
		expect(telegramWebhookTarget(null)).toBeNull();
	});

	it("turn browser push on only with every key", () => {
		expect(webPushConfig(PUSH_ENV)).toEqual({
			privateKey: "private",
			publicKey: "public",
			siteUrl: "https://updatenight.com",
			subject: "mailto:hello@updatenight.com",
		});
		expect(webPushConfig({ ...PUSH_ENV, VAPID_SUBJECT: "hello" })).toBeNull();
		expect(webPushConfig({ ...PUSH_ENV, VAPID_PUBLIC_KEY: "" })).toBeNull();
		expect(
			webPushConfig({ ...PUSH_ENV, WEB_PUSH_ENABLED: "false" })
		).toBeNull();
		expect(alertsOn(PUSH_ENV)).toBe(true);
	});

	it("offer the digest only while the newsletter is public", () => {
		expect(availableAlertTypes({})).toEqual([
			"reply",
			"follow",
			"following",
			"job",
		]);
		expect(availableAlertTypes({ NEWSLETTER_PUBLIC_ENABLED: "true" })).toEqual([
			"reply",
			"follow",
			"following",
			"job",
			"digest",
		]);
	});
});

describe("the alert mails", () => {
	const MAIL_ENV = {
		BETTER_AUTH_URL: "https://api.updatenight.com/",
		EMAIL_ALERTS_ENABLED: "true",
		NEWSLETTER_TOKEN_SECRET: "k".repeat(32),
		SITE_URL: "https://app.updatenight.com/",
		USESEND_API_KEY: "us_test",
	};

	it("are on only when they can be sent and turned off again", () => {
		expect(emailAlertsConfig(MAIL_ENV)).toEqual({
			keys: { current: "k".repeat(32) },
			publicApiUrl: "https://api.updatenight.com",
			siteUrl: "https://app.updatenight.com",
		});
		for (const name of [
			"BETTER_AUTH_URL",
			"EMAIL_ALERTS_ENABLED",
			"NEWSLETTER_TOKEN_SECRET",
			"USESEND_API_KEY",
		]) {
			expect(emailAlertsConfig({ ...MAIL_ENV, [name]: "" }), name).toBeNull();
		}
		expect(alertsOn(MAIL_ENV)).toBe(false);
	});

	it("stay off with every key set while the switch is not exactly true", () => {
		for (const EMAIL_ALERTS_ENABLED of [undefined, "false", "1", "TRUE"]) {
			expect(
				emailAlertsConfig({ ...MAIL_ENV, EMAIL_ALERTS_ENABLED })
			).toBeNull();
		}
	});

	it("about jobs need a second switch, which is off by default", () => {
		expect(jobMailsOn(MAIL_ENV)).toBe(false);
		const both = { ...MAIL_ENV, JOB_ALERT_EMAILS_ENABLED: "true" };
		expect(jobMailsOn(both)).toBe(true);
		expect(jobMailsOn({ ...both, JOB_ALERT_EMAILS_ENABLED: "1" })).toBe(false);
		expect(jobMailsOn({ ...both, EMAIL_ALERTS_ENABLED: "false" })).toBe(false);
	});

	it("say in the server log what is missing", () => {
		expect(mailWarning(MAIL_ENV)).toBeNull();
		expect(mailWarning({})).toContain("USESEND_API_KEY is not set");
		expect(mailWarning({ USESEND_API_KEY: "us_secret" })).toBeNull();
		const halfSet = mailWarning({
			EMAIL_ALERTS_ENABLED: "true",
			USESEND_API_KEY: "us_secret",
		});
		expect(halfSet).toContain("NEWSLETTER_TOKEN_SECRET");
		expect(halfSet).not.toContain("us_secret");
	});

	it("are both on until one is turned off", () => {
		expect(emailChoice([])).toEqual({ follow: true, reply: true });
		expect(emailChoice(["follow"])).toEqual({ follow: false, reply: true });
		expect(emailChoice([], true)).toEqual({
			follow: true,
			job: true,
			reply: true,
		});
		expect(emailChoice(["job"], true).job).toBe(false);
	});

	it("take a change of the mailed kinds only", () => {
		expect(readEmailTypePatch({ types: { reply: false } })).toEqual({
			reply: false,
		});
		expect(readEmailTypePatch({ types: { digest: false } })).toBeNull();
		expect(readEmailTypePatch({ types: { reply: "no" } })).toBeNull();
		expect(readEmailTypePatch(null)).toBeNull();
	});
});

describe("alert type toggles", () => {
	it("count every kind as on until the member changes one", () => {
		expect(typeChoice(undefined)).toEqual({
			digest: true,
			follow: true,
			following: true,
			job: true,
			reply: true,
		});
		expect(wantsType(null, "reply")).toBe(true);
		expect(wantsType(["follow"], "reply")).toBe(false);
	});

	it("apply a change and keep the settings order", () => {
		expect(applyTypePatch(undefined, { follow: false })).toEqual([
			"reply",
			"following",
			"job",
			"digest",
		]);
		expect(applyTypePatch(["digest"], { reply: true })).toEqual([
			"reply",
			"digest",
		]);
		expect(applyTypePatch(["reply"], { reply: false })).toEqual([]);
		expect(typeChoice([])).toEqual({
			digest: false,
			follow: false,
			following: false,
			job: false,
			reply: false,
		});
	});

	it("refuse unknown kinds and values that are not booleans", () => {
		expect(readTypePatch({ types: { reply: false } })).toEqual({
			reply: false,
		});
		expect(readTypePatch({ types: { mentions: true } })).toBeNull();
		expect(readTypePatch({ types: { reply: "no" } })).toBeNull();
		expect(readTypePatch({ types: {} })).toBeNull();
		expect(readTypePatch({ types: ["reply"] })).toBeNull();
		expect(readTypePatch(null)).toBeNull();
	});
});

describe("buildAlert", () => {
	it("builds each kind with a path on the site", () => {
		expect(
			buildAlert({
				actorName: "Ada",
				postId: "p1",
				text: "  Nice\n\npost  ",
				type: "reply",
			})
		).toEqual({
			body: "Nice post",
			path: "/posts/p1",
			tag: "reply-p1",
			title: "Ada replied to you",
			type: "reply",
		});
		expect(
			buildAlert({
				actorHandle: "ada",
				actorName: "Ada",
				ownHandle: "bob",
				type: "follow",
			}).path
		).toBe("/people/ada");
		expect(
			buildAlert({
				actorHandle: null,
				actorName: "",
				ownHandle: "bob",
				type: "follow",
			})
		).toMatchObject({
			path: "/people/bob/followers",
			title: "Someone followed you",
		});
		expect(
			buildAlert({
				actorName: "Ada",
				postId: "p2",
				text: "Hi",
				type: "following",
			})
		).toMatchObject({ path: "/posts/p2", title: "Ada posted" });
		expect(
			buildAlert({
				slug: "daily-2026-12-14",
				subject: "AI tools",
				type: "digest",
			})
		).toMatchObject({
			body: "AI tools",
			path: "/newsletter/daily-2026-12-14",
			type: "digest",
		});
	});

	it("keeps the alerts of two followers without a profile apart", () => {
		const follow = (actorHandle: string | null) =>
			buildAlert({
				actorHandle,
				actorName: "",
				ownHandle: "bob",
				type: "follow",
			}).tag;
		expect(follow(null)).not.toBe(follow(null));
		expect(follow("ada")).toBe("follow-ada");
	});

	it("cuts long text and encodes path parts", () => {
		expect(snippet("x".repeat(300))).toHaveLength(140);
		expect(snippet("x".repeat(300)).endsWith("...")).toBe(true);
		expect(
			buildAlert({ actorName: "A", postId: "../x?y", text: "", type: "reply" })
				.path
		).toBe("/posts/..%2Fx%3Fy");
	});
});

describe("push payloads and subscriptions", () => {
	const keys = { auth: "a".repeat(22), p256dh: `B${"c".repeat(86)}` };

	it("builds the payload the service worker reads", () => {
		const message = buildAlert({
			actorName: "Ada",
			postId: "p1",
			text: "Hi",
			type: "reply",
		});
		expect(pushPayload(message)).toEqual({
			body: "Hi",
			tag: "reply-p1",
			title: "Ada replied to you",
			url: "/posts/p1",
		});
	});

	it("takes subscriptions from known push services only", () => {
		const endpoint = "https://fcm.googleapis.com/fcm/send/abc";
		expect(readPushSubscription({ endpoint, keys })).toEqual({
			...keys,
			endpoint,
		});
		expect(
			readPushSubscription({
				endpoint: "https://web.push.apple.com/QGx",
				keys,
			})
		).not.toBeNull();
		for (const bad of [
			"http://fcm.googleapis.com/fcm/send/abc",
			"https://evil.example.com/fcm.googleapis.com",
			"https://fcm.googleapis.com.evil.example/x",
			"https://user:pw@fcm.googleapis.com/x",
			"https://fcm.googleapis.com:8443/x",
			"https://169.254.169.254/latest",
		]) {
			expect(readPushSubscription({ endpoint: bad, keys })).toBeNull();
		}
		expect(
			readPushSubscription({ endpoint, keys: { ...keys, auth: "short" } })
		).toBeNull();
		expect(
			readPushSubscription({ endpoint, keys: { ...keys, p256dh: "a b" } })
		).toBeNull();
		expect(readPushSubscription({ endpoint })).toBeNull();
	});

	it("reads the endpoint to remove", () => {
		expect(readEndpoint({ endpoint: "https://fcm.googleapis.com/x" })).toBe(
			"https://fcm.googleapis.com/x"
		);
		expect(readEndpoint({ endpoint: "nope" })).toBeNull();
		expect(readEndpoint({})).toBeNull();
	});
});

describe("firstInWindow", () => {
	it("lets one alert through per key and window", () => {
		const seen = new Map<string, number>();
		expect(firstInWindow(seen, "a:b", 0, 100)).toBe(true);
		expect(firstInWindow(seen, "a:b", 50, 100)).toBe(false);
		expect(firstInWindow(seen, "a:c", 50, 100)).toBe(true);
		expect(firstInWindow(seen, "a:b", 150, 100)).toBe(true);
	});
});
