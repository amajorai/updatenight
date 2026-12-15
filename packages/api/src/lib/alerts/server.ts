import { alertsOn, telegramAlertsConfig } from "./config.ts";
import { alertNewDigests } from "./events.ts";
import { setTelegramWebhook } from "./telegram.ts";

const DIGEST_CHECK_MS = 5 * 60 * 1000;

/** Where Telegram posts the bot's messages. */
export function telegramWebhookUrl(publicApiUrl: string): string {
	return `${publicApiUrl}/api/alerts/telegram/webhook`;
}

/**
 * Starts the alert work inside the API server: points the Telegram bot at
 * our webhook and checks for newly sent digests every few minutes. Does
 * nothing while both alert channels are off.
 */
export async function startAlertsInServer(
	source: Record<string, string | undefined> = process.env
): Promise<void> {
	if (!alertsOn(source)) {
		return;
	}
	const telegram = telegramAlertsConfig(source);
	if (telegram?.publicApiUrl) {
		const ok = await setTelegramWebhook({
			secret: telegram.webhookSecret,
			token: telegram.token,
			url: telegramWebhookUrl(telegram.publicApiUrl),
		});
		console.info(`[alerts] telegram webhook ${ok ? "set" : "not set"}`);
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
