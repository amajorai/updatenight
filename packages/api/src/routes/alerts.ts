import type {
	MyAlerts,
	MyEmailAlerts,
	TelegramLinkStart,
} from "@updatenight/types/alerts";
import { type Context, Hono } from "hono";
import {
	availableAlertTypes,
	type EmailAlertsConfig,
	emailAlertsConfig,
	jobMailsOn,
	type TelegramAlertsConfig,
	telegramAlertsConfig,
	type WebPushConfig,
	webPushConfig,
} from "../lib/alerts/config.ts";
import {
	emailChoice,
	readEmailTypePatch,
	readTypePatch,
	typeChoice,
} from "../lib/alerts/prefs.ts";
import { readEndpoint, readPushSubscription } from "../lib/alerts/push.ts";
import {
	countPushDevices,
	deletePushSubscription,
	hasPushSubscription,
	linkChat,
	readAlertAccount,
	readEmailOff,
	readSettings,
	saveEmailChoice,
	saveLinkCode,
	savePushSubscription,
	unlinkChat,
	unlinkUser,
} from "../lib/alerts/store.ts";
import {
	escapeHtml,
	hashLinkCode,
	newLinkCode,
	readTelegramUpdate,
	replyTelegramMessage,
	telegramStartLink,
	webhookSecretMatches,
} from "../lib/alerts/telegram.ts";
import { saveTypeChoice } from "../lib/alerts/type-store.ts";
import { requireUserMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";

export interface AlertRouteDeps {
	countPushDevices: typeof countPushDevices;
	deletePushSubscription: typeof deletePushSubscription;
	email: () => EmailAlertsConfig | null;
	hasPushSubscription: typeof hasPushSubscription;
	jobMails: () => boolean;
	linkChat: typeof linkChat;
	now: () => Date;
	push: () => WebPushConfig | null;
	readAccount: typeof readAlertAccount;
	readEmailOff: typeof readEmailOff;
	readSettings: typeof readSettings;
	saveEmailChoice: typeof saveEmailChoice;
	saveLinkCode: typeof saveLinkCode;
	savePushSubscription: typeof savePushSubscription;
	saveTypes: typeof saveTypeChoice;
	/** Replies go out as their own call, so they work through a relay too. */
	sendTelegram: (input: {
		chatId: string;
		html: string;
		token: string;
	}) => Promise<unknown>;
	telegram: () => TelegramAlertsConfig | null;
	types: typeof availableAlertTypes;
	unlinkChat: typeof unlinkChat;
	unlinkUser: typeof unlinkUser;
}

const defaultDeps: AlertRouteDeps = {
	countPushDevices,
	deletePushSubscription,
	email: () => emailAlertsConfig(),
	hasPushSubscription,
	jobMails: () => jobMailsOn(),
	linkChat,
	now: () => new Date(),
	push: () => webPushConfig(),
	readAccount: readAlertAccount,
	readEmailOff,
	readSettings,
	saveEmailChoice,
	saveLinkCode,
	savePushSubscription,
	saveTypes: saveTypeChoice,
	sendTelegram: (input) => replyTelegramMessage(input),
	telegram: () => telegramAlertsConfig(),
	types: () => availableAlertTypes(),
	unlinkChat,
	unlinkUser,
};

const NOT_FOUND = { error: "Not found" } as const;
const BAD_BODY = { error: "Invalid request" } as const;

async function myEmailAlerts(
	userId: string,
	deps: AlertRouteDeps
): Promise<MyEmailAlerts> {
	const [off, account] = await Promise.all([
		deps.readEmailOff(userId),
		deps.readAccount(userId),
	]);
	return {
		types: emailChoice(off, deps.jobMails()),
		verified: account?.verified === true,
	};
}

async function myAlerts(
	userId: string,
	deps: AlertRouteDeps
): Promise<MyAlerts | null> {
	const telegram = deps.telegram();
	const push = deps.push();
	const email = deps.email();
	if (!(telegram || push || email)) {
		return null;
	}
	const settings = await deps.readSettings(userId);
	return {
		email: email ? await myEmailAlerts(userId, deps) : null,
		push: push
			? {
					devices: await deps.countPushDevices(userId),
					publicKey: push.publicKey,
					types: typeChoice(settings.pushTypes),
				}
			: null,
		telegram: telegram
			? {
					bot: telegram.bot,
					linked: settings.telegramChatId !== null,
					linkedName: settings.linkedName,
					types: typeChoice(settings.telegramTypes),
				}
			: null,
		types: deps.types(),
	};
}

async function jsonBody(c: Context<AppEnv>): Promise<unknown> {
	try {
		return await c.req.json();
	} catch {
		return null;
	}
}

/** The signed-in member's alert settings, under /api/alerts. */
export function createAlertRoutes(deps: AlertRouteDeps = defaultDeps) {
	const routes = new Hono<AppEnv>();
	routes.use("*", requireUserMiddleware());

	const answerMine = async (c: Context<AppEnv>) => {
		const user = c.get("user");
		const mine = user ? await myAlerts(user.id, deps) : null;
		return mine ? c.json(mine) : c.json(NOT_FOUND, 404);
	};

	routes.get("/me", answerMine);

	routes.post("/telegram/link", async (c) => {
		const telegram = deps.telegram();
		const user = c.get("user");
		if (!(telegram && user)) {
			return c.json(NOT_FOUND, 404);
		}
		const link = newLinkCode(deps.now());
		await deps.saveLinkCode(user.id, link.hash, link.expiresAt);
		const answer: TelegramLinkStart = {
			expiresAt: link.expiresAt.toISOString(),
			url: telegramStartLink(telegram.bot, link.code),
		};
		return c.json(answer);
	});

	routes.delete("/telegram", async (c) => {
		const user = c.get("user");
		if (!(deps.telegram() && user)) {
			return c.json(NOT_FOUND, 404);
		}
		await deps.unlinkUser(user.id);
		return answerMine(c);
	});

	const putTypes =
		(channel: "push" | "telegram") => async (c: Context<AppEnv>) => {
			const user = c.get("user");
			const on = channel === "push" ? deps.push() : deps.telegram();
			if (!(on && user)) {
				return c.json(NOT_FOUND, 404);
			}
			const patch = readTypePatch(await jsonBody(c));
			if (!patch) {
				return c.json(BAD_BODY, 400);
			}
			const field = channel === "push" ? "pushTypes" : "telegramTypes";
			await deps.saveTypes(user.id, field, patch);
			return answerMine(c);
		};
	routes.put("/telegram/types", putTypes("telegram"));
	routes.put("/push/types", putTypes("push"));
	routes.put("/email/types", async (c) => {
		const user = c.get("user");
		if (!(deps.email() && user)) {
			return c.json(NOT_FOUND, 404);
		}
		const patch = readEmailTypePatch(await jsonBody(c));
		if (!patch) {
			return c.json(BAD_BODY, 400);
		}
		await deps.saveEmailChoice(user.id, patch);
		return answerMine(c);
	});

	routes.post("/push/subscriptions", async (c) => {
		const user = c.get("user");
		if (!(deps.push() && user)) {
			return c.json(NOT_FOUND, 404);
		}
		const subscription = readPushSubscription(await jsonBody(c));
		if (!subscription) {
			return c.json(BAD_BODY, 400);
		}
		await deps.savePushSubscription(user.id, subscription);
		return answerMine(c);
	});

	// Whether this browser gets the member's alerts. The endpoint is a secret
	// address, so it comes in the body and never in the URL.
	routes.post("/push/subscriptions/check", async (c) => {
		const user = c.get("user");
		if (!(deps.push() && user)) {
			return c.json(NOT_FOUND, 404);
		}
		const endpoint = readEndpoint(await jsonBody(c));
		if (!endpoint) {
			return c.json(BAD_BODY, 400);
		}
		const known = await deps.hasPushSubscription(user.id, endpoint);
		return c.json({ known });
	});

	routes.delete("/push/subscriptions", async (c) => {
		const user = c.get("user");
		if (!(deps.push() && user)) {
			return c.json(NOT_FOUND, 404);
		}
		const endpoint = readEndpoint(await jsonBody(c));
		if (!endpoint) {
			return c.json(BAD_BODY, 400);
		}
		await deps.deletePushSubscription(user.id, endpoint);
		return answerMine(c);
	});

	return routes;
}

/**
 * Telegram's webhook, public and in front of the session lookup. Only calls
 * with our secret header count. Telegram retries any answer but 200, so
 * every message it should not act on gets an empty 200.
 */
export function createTelegramWebhookRoutes(
	deps: AlertRouteDeps = defaultDeps
) {
	const routes = new Hono<AppEnv>();
	routes.post("/webhook", async (c) => {
		const telegram = deps.telegram();
		if (!telegram) {
			return c.json(NOT_FOUND, 404);
		}
		const secret = c.req.header("X-Telegram-Bot-Api-Secret-Token");
		if (!webhookSecretMatches(secret, telegram.webhookSecret)) {
			return c.json({ error: "Unauthorized" }, 401);
		}
		const command = readTelegramUpdate(await jsonBody(c));
		if (!command) {
			return c.body(null, 200);
		}
		const settingsUrl = escapeHtml(`${telegram.siteUrl}/account`);
		// Telegram retries any answer but 200, and a relay in front of us may
		// not pass our answer on, so the reply is a call of its own. The
		// webhook does not wait for it: Telegram sends a slow update again.
		const answer = (html: string) => {
			deps
				.sendTelegram({
					chatId: command.chatId,
					html,
					token: telegram.token,
				})
				.catch((error: unknown) => {
					const name = error instanceof Error ? error.name : "error";
					console.error(`[alerts] telegram reply failed: ${name}`);
				});
			return c.body(null, 200);
		};
		if (command.kind === "stop") {
			const dropped = await deps.unlinkChat(command.chatId);
			return answer(
				dropped
					? "Alerts are off for this chat. You can link it again from your Update Night settings."
					: "This chat gets no Update Night alerts."
			);
		}
		const userId = command.code
			? await deps.linkChat({
					chatId: command.chatId,
					hash: hashLinkCode(command.code),
					name: command.name,
					now: deps.now(),
				})
			: null;
		if (userId) {
			return answer(
				"Linked. Your Update Night alerts will come here. Send /stop to turn them off."
			);
		}
		const lead = command.code
			? "This link has expired or was used already."
			: "To get alerts here, link this chat from your Update Night settings.";
		return answer(
			`${lead} Open <a href="${settingsUrl}">your settings</a> and press Link Telegram.`
		);
	});
	return routes;
}

export const alerts = createAlertRoutes();
export const telegramWebhook = createTelegramWebhookRoutes();
