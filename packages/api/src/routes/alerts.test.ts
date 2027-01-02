import { describe, expect, it, mock } from "bun:test";
import type { MyAlerts, TelegramLinkStart } from "@updatenight/types/alerts";
import { Hono } from "hono";
import type {
	EmailAlertsConfig,
	TelegramAlertsConfig,
	WebPushConfig,
} from "../lib/alerts/config.ts";
import type { AlertSettingsView } from "../lib/alerts/store.ts";
import { hashLinkCode } from "../lib/alerts/telegram.ts";
import type { AppEnv } from "../types.ts";
import {
	type AlertRouteDeps,
	createAlertRoutes,
	createTelegramWebhookRoutes,
} from "./alerts.ts";

const SECRET = "s".repeat(32);
const TELEGRAM: TelegramAlertsConfig = {
	bot: "UpdateNightBot",
	publicApiUrl: "https://api.updatenight.com",
	setWebhook: false,
	siteUrl: "https://updatenight.com",
	token: "T",
	webhookSecret: SECRET,
};
const PUSH: WebPushConfig = {
	privateKey: "private",
	publicKey: "BPublicKey",
	siteUrl: "https://updatenight.com",
	subject: "mailto:hello@updatenight.com",
};
const EMAIL: EmailAlertsConfig = {
	keys: { current: "k".repeat(32) },
	publicApiUrl: "https://api.updatenight.com",
	siteUrl: "https://app.updatenight.com",
};
const NOW = new Date("2026-12-14T02:00:00Z");
const START_LINK =
	/^https:\/\/t\.me\/UpdateNightBot\?start=([A-Za-z0-9_-]{24})$/;
const ALL_ON = {
	digest: true,
	follow: true,
	following: true,
	job: true,
	reaction: true,
	reply: true,
	request: true,
	topic: true,
};

function setup(
	overrides: Partial<AlertRouteDeps> = {},
	settings: Partial<AlertSettingsView> = {}
) {
	const deps: AlertRouteDeps = {
		countPushDevices: mock(async () => 1),
		deletePushSubscription: mock(async () => undefined),
		email: () => null,
		hasPushSubscription: mock(async () => true),
		jobMails: () => false,
		linkChat: mock(async () => null),
		now: () => NOW,
		push: () => PUSH,
		readAccount: mock(async () => ({
			banned: false,
			email: "ada@example.com",
			verified: true,
		})),
		readEmailOff: mock(async () => []),
		readSettings: mock(async () => ({
			linkedName: null,
			pushTypes: undefined,
			telegramChatId: null,
			telegramTypes: undefined,
			...settings,
		})),
		saveEmailChoice: mock(async () => undefined),
		saveLinkCode: mock(async () => undefined),
		savePushSubscription: mock(async () => undefined),
		saveTypes: mock(async () => undefined),
		sendTelegram: mock(async () => "ok"),
		telegram: () => TELEGRAM,
		types: () => ["reply", "follow", "following"],
		unlinkChat: mock(async () => true),
		unlinkUser: mock(async () => undefined),
		...overrides,
	};
	const app = new Hono<AppEnv>();
	app.route("/alerts/telegram", createTelegramWebhookRoutes(deps));
	app.use("*", async (c, next) => {
		const user = c.req.header("x-test-user");
		c.set(
			"user",
			user ? ({ email: "", id: user } as AppEnv["Variables"]["user"]) : null
		);
		c.set("session", null);
		await next();
	});
	app.route("/alerts", createAlertRoutes(deps));
	return { app, deps };
}

const AS_ADA = { "x-test-user": "ada" };

function send(method: string, body: unknown, headers = AS_ADA): RequestInit {
	return {
		body: JSON.stringify(body),
		headers: { ...headers, "Content-Type": "application/json" },
		method,
	};
}

describe("GET /alerts/me", () => {
	it("is a 404 while every channel is off", async () => {
		const { app } = setup({ push: () => null, telegram: () => null });
		const res = await app.request("/alerts/me", { headers: AS_ADA });
		expect(res.status).toBe(404);
	});

	it("needs a signed-in member", async () => {
		const { app } = setup();
		expect((await app.request("/alerts/me")).status).toBe(401);
	});

	it("answers each channel that is on", async () => {
		const { app } = setup(
			{ push: () => null },
			{ linkedName: "@ada", telegramChatId: "42", telegramTypes: ["reply"] }
		);
		const res = await app.request("/alerts/me", { headers: AS_ADA });
		expect(res.status).toBe(200);
		const body = (await res.json()) as MyAlerts;
		expect(body).toEqual({
			email: null,
			push: null,
			telegram: {
				bot: "UpdateNightBot",
				linked: true,
				linkedName: "@ada",
				types: {
					digest: false,
					follow: false,
					following: false,
					job: false,
					reaction: false,
					reply: true,
					request: false,
					topic: false,
				},
			},
			types: ["reply", "follow", "following"],
		});
	});
});

describe("the email channel", () => {
	const mailOnly: Partial<AlertRouteDeps> = {
		email: () => EMAIL,
		push: () => null,
		telegram: () => null,
	};

	it("shows its two kinds, also as the only channel", async () => {
		const { app } = setup({ ...mailOnly, readEmailOff: async () => ["reply"] });
		const res = await app.request("/alerts/me", { headers: AS_ADA });
		expect(res.status).toBe(200);
		expect(((await res.json()) as MyAlerts).email).toEqual({
			types: { follow: true, reply: false },
			verified: true,
		});
	});

	it("shows the job mails only while the server sends them", async () => {
		const { app } = setup({
			...mailOnly,
			jobMails: () => true,
			readEmailOff: async () => ["job"],
		});
		const res = await app.request("/alerts/me", { headers: AS_ADA });
		expect(((await res.json()) as MyAlerts).email?.types).toEqual({
			follow: true,
			job: false,
			reply: true,
		});
	});

	it("says when the address is not confirmed", async () => {
		const { app } = setup({
			...mailOnly,
			readAccount: async () => ({
				banned: false,
				email: "ada@example.com",
				verified: false,
			}),
		});
		const res = await app.request("/alerts/me", { headers: AS_ADA });
		expect(((await res.json()) as MyAlerts).email?.verified).toBe(false);
	});

	it("saves one kind and leaves the other alone", async () => {
		const { app, deps } = setup(mailOnly);
		const res = await app.request(
			"/alerts/email/types",
			send("PUT", { types: { follow: false } })
		);
		expect(res.status).toBe(200);
		expect(deps.saveEmailChoice).toHaveBeenCalledWith("ada", { follow: false });
	});

	it("refuses kinds that are never mailed, and is a 404 while off", async () => {
		const { app, deps } = setup(mailOnly);
		const body = send("PUT", { types: { digest: false } });
		expect((await app.request("/alerts/email/types", body)).status).toBe(400);
		const off = setup();
		const good = send("PUT", { types: { follow: false } });
		expect((await off.app.request("/alerts/email/types", good)).status).toBe(
			404
		);
		expect(deps.saveEmailChoice).not.toHaveBeenCalled();
		expect(off.deps.saveEmailChoice).not.toHaveBeenCalled();
	});
});

describe("Telegram linking", () => {
	it("makes a one-time start link and stores only its hash", async () => {
		const { app, deps } = setup();
		const res = await app.request("/alerts/telegram/link", send("POST", {}));
		expect(res.status).toBe(200);
		const body = (await res.json()) as TelegramLinkStart;
		const code = START_LINK.exec(body.url)?.[1] ?? "";
		expect(code).not.toBe("");
		expect(body.expiresAt).toBe("2026-12-14T02:15:00.000Z");
		expect(deps.saveLinkCode).toHaveBeenCalledWith(
			"ada",
			hashLinkCode(code),
			new Date("2026-12-14T02:15:00.000Z")
		);
	});

	it("is a 404 while Telegram is off", async () => {
		const { app, deps } = setup({ telegram: () => null });
		const res = await app.request("/alerts/telegram/link", send("POST", {}));
		expect(res.status).toBe(404);
		expect(deps.saveLinkCode).not.toHaveBeenCalled();
	});

	it("unlinks the chat", async () => {
		const { app, deps } = setup();
		const res = await app.request("/alerts/telegram", send("DELETE", {}));
		expect(res.status).toBe(200);
		expect(deps.unlinkUser).toHaveBeenCalledWith("ada");
	});

	it("refuses a write from another site", async () => {
		const { app, deps } = setup();
		const res = await app.request(
			"/alerts/telegram/link",
			send("POST", {}, {
				...AS_ADA,
				cookie: "a=b",
				origin: "https://evil.example",
			} as typeof AS_ADA)
		);
		expect(res.status).toBe(403);
		expect(deps.saveLinkCode).not.toHaveBeenCalled();
	});
});

describe("alert type toggles", () => {
	it("saves one channel's change", async () => {
		const { app, deps } = setup({}, { pushTypes: ["reply", "follow"] });
		const res = await app.request(
			"/alerts/push/types",
			send("PUT", { types: { follow: false, following: true } })
		);
		expect(res.status).toBe(200);
		expect(deps.saveTypes).toHaveBeenCalledWith("ada", "pushTypes", {
			follow: false,
			following: true,
		});
	});

	it("refuses a bad body", async () => {
		const { app, deps } = setup();
		const res = await app.request(
			"/alerts/telegram/types",
			send("PUT", { types: { everything: true } })
		);
		expect(res.status).toBe(400);
		expect(deps.saveTypes).not.toHaveBeenCalled();
	});
});

describe("browser subscriptions", () => {
	const subscription = {
		endpoint: "https://fcm.googleapis.com/fcm/send/abc",
		keys: { auth: "a".repeat(22), p256dh: "b".repeat(87) },
	};

	it("keeps a browser's subscription", async () => {
		const { app, deps } = setup();
		const res = await app.request(
			"/alerts/push/subscriptions",
			send("POST", subscription)
		);
		expect(res.status).toBe(200);
		expect(deps.savePushSubscription).toHaveBeenCalledWith("ada", {
			auth: subscription.keys.auth,
			endpoint: subscription.endpoint,
			p256dh: subscription.keys.p256dh,
		});
		expect(((await res.json()) as MyAlerts).push).toEqual({
			devices: 1,
			publicKey: "BPublicKey",
			types: ALL_ON,
		});
	});

	it("refuses an endpoint outside the push services", async () => {
		const { app, deps } = setup();
		const res = await app.request(
			"/alerts/push/subscriptions",
			send("POST", { ...subscription, endpoint: "https://evil.example/x" })
		);
		expect(res.status).toBe(400);
		expect(deps.savePushSubscription).not.toHaveBeenCalled();
	});

	it("says whether it knows this browser of the member", async () => {
		const known = mock(async (userId: string) => userId === "ada");
		const { app } = setup({ hasPushSubscription: known });
		const check = (headers: typeof AS_ADA, body: unknown) =>
			app.request(
				"/alerts/push/subscriptions/check",
				send("POST", body, headers)
			);
		const { endpoint } = subscription;
		const mine = await check(AS_ADA, { endpoint });
		expect(await mine.json()).toEqual({ known: true });
		expect(known).toHaveBeenCalledWith("ada", endpoint);
		const other = await check({ "x-test-user": "bob" }, { endpoint });
		expect(await other.json()).toEqual({ known: false });
		expect((await check(AS_ADA, {})).status).toBe(400);
		const off = setup({ push: () => null });
		const gone = await off.app.request(
			"/alerts/push/subscriptions/check",
			send("POST", { endpoint })
		);
		expect(gone.status).toBe(404);
	});

	it("removes one and is a 404 while push is off", async () => {
		const { app, deps } = setup();
		const res = await app.request(
			"/alerts/push/subscriptions",
			send("DELETE", { endpoint: subscription.endpoint })
		);
		expect(res.status).toBe(200);
		expect(deps.deletePushSubscription).toHaveBeenCalledWith(
			"ada",
			subscription.endpoint
		);
		const off = setup({ push: () => null });
		const gone = await off.app.request(
			"/alerts/push/subscriptions",
			send("POST", subscription)
		);
		expect(gone.status).toBe(404);
	});
});

function update(text: string, secret = SECRET): RequestInit {
	return {
		body: JSON.stringify({
			message: { chat: { first_name: "Ada", id: 42, type: "private" }, text },
			update_id: 7,
		}),
		headers: {
			"Content-Type": "application/json",
			"X-Telegram-Bot-Api-Secret-Token": secret,
		},
		method: "POST",
	};
}

/** The one reply the webhook sent, as its own Telegram call. */
function sentReply(deps: AlertRouteDeps) {
	const calls = (deps.sendTelegram as ReturnType<typeof mock>).mock.calls;
	expect(calls).toHaveLength(1);
	return calls[0]?.[0] as { chatId: string; html: string; token: string };
}

describe("POST /alerts/telegram/webhook", () => {
	const code = "c".repeat(24);

	it("needs the secret and Telegram on", async () => {
		const { app, deps } = setup();
		const res = await app.request(
			"/alerts/telegram/webhook",
			update(`/start ${code}`, "wrong".repeat(4))
		);
		expect(res.status).toBe(401);
		expect(deps.linkChat).not.toHaveBeenCalled();
		const off = setup({ telegram: () => null });
		expect(
			(await off.app.request("/alerts/telegram/webhook", update("/stop")))
				.status
		).toBe(404);
	});

	it("links the chat with a good start code", async () => {
		const { app, deps } = setup({ linkChat: mock(async () => "ada") });
		const res = await app.request(
			"/alerts/telegram/webhook",
			update(`/start ${code}`)
		);
		expect(res.status).toBe(200);
		expect(deps.linkChat).toHaveBeenCalledWith({
			chatId: "42",
			hash: hashLinkCode(code),
			name: "Ada",
			now: NOW,
		});
		expect(await res.text()).toBe("");
		const sent = sentReply(deps);
		expect(sent.chatId).toBe("42");
		expect(sent.token).toBe("T");
		expect(sent.html).toStartWith("Linked.");
	});

	it("tells an expired code to link again", async () => {
		const { app, deps } = setup();
		const res = await app.request(
			"/alerts/telegram/webhook",
			update(`/start ${code}`)
		);
		expect(res.status).toBe(200);
		const { html } = sentReply(deps);
		expect(html).toContain("expired");
		expect(html).toContain('href="https://updatenight.com/account"');
	});

	it("answers at once while Telegram takes no reply", async () => {
		const replies: AlertRouteDeps["sendTelegram"][] = [
			() => new Promise(() => undefined),
			() => Promise.reject(new Error("down")),
		];
		for (const sendTelegram of replies) {
			const { app, deps } = setup({ sendTelegram });
			const res = await app.request(
				"/alerts/telegram/webhook",
				update("/stop")
			);
			expect(res.status).toBe(200);
			expect(deps.unlinkChat).toHaveBeenCalledWith("42");
		}
	});

	it("stops alerts on /stop and ignores other messages", async () => {
		const { app, deps } = setup();
		const res = await app.request("/alerts/telegram/webhook", update("/stop"));
		expect(res.status).toBe(200);
		expect(deps.unlinkChat).toHaveBeenCalledWith("42");
		expect(sentReply(deps).html).toContain("Alerts are off");
		const other = await app.request("/alerts/telegram/webhook", update("hi"));
		expect(other.status).toBe(200);
		expect(await other.text()).toBe("");
		expect(deps.sendTelegram).toHaveBeenCalledTimes(1);
	});
});
