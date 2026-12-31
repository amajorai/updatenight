import {
	type TelegramAlertsConfig,
	telegramAlertsConfig,
	type WebPushConfig,
	webPushConfig,
} from "./config.ts";
import type { AlertMessage, SendOutcome } from "./messages.ts";
import {
	type PhoneChannel,
	phoneChannel,
	type SendCount,
} from "./phone-deliver.ts";
import { wantsType } from "./prefs.ts";
import {
	type PushSender,
	type PushSubscriptionInput,
	pushPayload,
	sendWebPush,
} from "./push.ts";
import {
	type AlertSettingsView,
	deletePushEndpoint,
	isBanned,
	pushSubscriptionsOf,
	readSettings,
	unlinkChat,
} from "./store.ts";
import {
	sendTelegramMessage,
	type TelegramSendResult,
	telegramAlertText,
} from "./telegram.ts";

export interface DeliverDeps {
	deletePushEndpoint: (endpoint: string) => Promise<void>;
	isBanned: (userId: string) => Promise<boolean>;
	/** The phone app; left out, no phone is asked. */
	phone?: PhoneChannel;
	push: () => WebPushConfig | null;
	pushSubscriptionsOf: (userId: string) => Promise<PushSubscriptionInput[]>;
	readSettings: (userId: string) => Promise<AlertSettingsView>;
	sendPush: PushSender;
	sendTelegram: (input: {
		chatId: string;
		html: string;
		token: string;
	}) => Promise<TelegramSendResult>;
	telegram: () => TelegramAlertsConfig | null;
	unlinkChat: (chatId: string) => Promise<boolean>;
}

export const defaultDeliverDeps: DeliverDeps = {
	deletePushEndpoint,
	isBanned,
	phone: phoneChannel,
	push: () => webPushConfig(),
	pushSubscriptionsOf,
	readSettings,
	sendPush: sendWebPush,
	sendTelegram: (input) => sendTelegramMessage(input),
	telegram: () => telegramAlertsConfig(),
	unlinkChat,
};

/** Which channels got the alert. */
export interface DeliverResult {
	/** Set when a channel that wants the alert could not be sent to. */
	failed?: true;
	/** How many phones; left out while phone alerts are off. */
	phone?: number;
	push: number;
	telegram: boolean;
}

/** One channel that got through is enough: a second alert would be a repeat. */
export function outcomeOf(result: DeliverResult): SendOutcome {
	if (result.telegram || result.push > 0 || (result.phone ?? 0) > 0) {
		return "sent";
	}
	return result.failed ? "failed" : "skipped";
}

function logFailure(what: string, error: unknown): void {
	const name = error instanceof Error ? error.name : "error";
	console.error(`[alerts] ${what} failed: ${name}`);
}

/** A channel that throws failed; the others keep their result. */
async function guarded<T>(work: Promise<T>, whenFailed: T): Promise<T> {
	try {
		return await work;
	} catch (error) {
		logFailure("delivery", error);
		return whenFailed;
	}
}

async function toTelegram(
	settings: AlertSettingsView,
	message: AlertMessage,
	deps: DeliverDeps
): Promise<SendOutcome> {
	const config = deps.telegram();
	const chatId = settings.telegramChatId;
	if (!(config && chatId && wantsType(settings.telegramTypes, message.type))) {
		return "skipped";
	}
	const result = await deps.sendTelegram({
		chatId,
		html: telegramAlertText(message, config.siteUrl),
		token: config.token,
	});
	if (result === "blocked") {
		await deps.unlinkChat(chatId);
		return "skipped";
	}
	return result === "ok" ? "sent" : "failed";
}

/** The next alert drops a browser that could not be dropped now. */
async function dropBrowser(endpoint: string, deps: DeliverDeps): Promise<void> {
	try {
		await deps.deletePushEndpoint(endpoint);
	} catch (error) {
		logFailure("browser clean-up", error);
	}
}

async function toBrowsers(
	userId: string,
	settings: AlertSettingsView,
	message: AlertMessage,
	deps: DeliverDeps
): Promise<SendCount> {
	const config = deps.push();
	if (!(config && wantsType(settings.pushTypes, message.type))) {
		return { failed: false, sent: 0 };
	}
	const subscriptions = await deps.pushSubscriptionsOf(userId);
	const payload = pushPayload(message);
	const results = await Promise.all(
		subscriptions.map(async (subscription) => {
			const result = await deps.sendPush(subscription, payload, config);
			if (result === "gone") {
				await dropBrowser(subscription.endpoint, deps);
			}
			return result;
		})
	);
	return {
		failed: results.includes("failed"),
		sent: results.filter((result) => result === "ok").length,
	};
}

/**
 * Sends one alert to a member's channels that want this kind. Never throws:
 * an alert is a courtesy and must not fail the action that caused it.
 */
export async function deliverAlert(
	userId: string,
	message: AlertMessage,
	deps: DeliverDeps = defaultDeliverDeps
): Promise<DeliverResult> {
	try {
		const phones = deps.phone?.on() ? deps.phone : null;
		if (!(deps.telegram() || deps.push() || phones)) {
			return { push: 0, telegram: false };
		}
		if (await deps.isBanned(userId)) {
			return { push: 0, telegram: false };
		}
		const settings = await deps.readSettings(userId);
		const [telegram, push, phone] = await Promise.all([
			guarded(toTelegram(settings, message, deps), "failed"),
			guarded(toBrowsers(userId, settings, message, deps), {
				failed: true,
				sent: 0,
			}),
			phones?.send(userId, message),
		]);
		const failed = telegram === "failed" || push.failed || phone?.failed;
		return {
			...(failed ? { failed: true as const } : {}),
			...(phone ? { phone: phone.sent } : {}),
			push: push.sent,
			telegram: telegram === "sent",
		};
	} catch (error) {
		logFailure("delivery", error);
		return { failed: true, push: 0, telegram: false };
	}
}
