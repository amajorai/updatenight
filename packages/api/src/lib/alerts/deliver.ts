import {
	type TelegramAlertsConfig,
	telegramAlertsConfig,
	type WebPushConfig,
	webPushConfig,
} from "./config.ts";
import type { AlertMessage } from "./messages.ts";
import { type PhoneChannel, phoneChannel } from "./phone-deliver.ts";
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
	/** How many phones; left out while phone alerts are off. */
	phone?: number;
	push: number;
	telegram: boolean;
}

async function toTelegram(
	settings: AlertSettingsView,
	message: AlertMessage,
	deps: DeliverDeps
): Promise<boolean> {
	const config = deps.telegram();
	const chatId = settings.telegramChatId;
	if (!(config && chatId && wantsType(settings.telegramTypes, message.type))) {
		return false;
	}
	const result = await deps.sendTelegram({
		chatId,
		html: telegramAlertText(message, config.siteUrl),
		token: config.token,
	});
	if (result === "blocked") {
		await deps.unlinkChat(chatId);
	}
	return result === "ok";
}

async function toBrowsers(
	userId: string,
	settings: AlertSettingsView,
	message: AlertMessage,
	deps: DeliverDeps
): Promise<number> {
	const config = deps.push();
	if (!(config && wantsType(settings.pushTypes, message.type))) {
		return 0;
	}
	const subscriptions = await deps.pushSubscriptionsOf(userId);
	const payload = pushPayload(message);
	const results = await Promise.all(
		subscriptions.map(async (subscription) => {
			const result = await deps.sendPush(subscription, payload, config);
			if (result === "gone") {
				await deps.deletePushEndpoint(subscription.endpoint);
			}
			return result;
		})
	);
	return results.filter((result) => result === "ok").length;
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
			toTelegram(settings, message, deps),
			toBrowsers(userId, settings, message, deps),
			phones?.send(userId, message),
		]);
		return { ...(phone === undefined ? {} : { phone }), push, telegram };
	} catch (error) {
		const name = error instanceof Error ? error.name : "error";
		console.error(`[alerts] delivery failed: ${name}`);
		return { push: 0, telegram: false };
	}
}
