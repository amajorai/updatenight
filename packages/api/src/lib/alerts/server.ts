import {
	alertsOn,
	type TelegramAlertsConfig,
	telegramAlertsConfig,
} from "./config.ts";
import { alertNewDigests } from "./events.ts";
import { setTelegramWebhook } from "./telegram.ts";

const DIGEST_CHECK_MS = 5 * 60 * 1000;

/** Where Telegram posts the bot's messages. */
export function telegramWebhookUrl(publicApiUrl: string): string {
	return `${publicApiUrl}/api/alerts/telegram/webhook`;
}

/**
 * Where the server should point the bot's webhook on start, or null to
 * leave it as it is. Only with TELEGRAM_SET_WEBHOOK=1: by default the
 * webhook stays with whoever set it (the Telegram relay worker), and
 * sending alerts needs only the bot token.
 */
export function telegramWebhookTarget(
	telegram: TelegramAlertsConfig | null
): string | null {
	if (!(telegram?.setWebhook && telegram.publicApiUrl)) {
		return null;
	}
	return telegramWebhookUrl(telegram.publicApiUrl);
}

/**
 * Starts the alert work inside the API server: points the Telegram bot at
 * our webhook when TELEGRAM_SET_WEBHOOK=1, and checks for newly sent digests
 * every few minutes. Does nothing while both alert channels are off.
 */
export async function startAlertsInServer(
	source: Record<string, string | undefined> = process.env
): Promise<void> {
	if (!alertsOn(source)) {
		return;
	}
	const telegram = telegramAlertsConfig(source);
	const webhookUrl = telegramWebhookTarget(telegram);
	if (telegram && webhookUrl) {
		const ok = await setTelegramWebhook({
			secret: telegram.webhookSecret,
			token: telegram.token,
			url: webhookUrl,
		});
		console.info(`[alerts] telegram webhook ${ok ? "set" : "not set"}`);
	} else if (telegram) {
		console.info("[alerts] telegram webhook left as it is");
	}
	const check = () => {
		alertNewDigests().catch((error: unknown) => {
			const name = error instanceof Error ? error.name : "error";
			console.error(`[alerts] digest check failed: ${name}`);
		});
	};
	const timer = setInterval(check, DIGEST_CHECK_MS);
	timer.unref?.();
	check();
}
