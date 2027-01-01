import { serverStop } from "@updatenight/config/server-stop";
import {
	alertsOn,
	EMAIL_ALERTS_ENV,
	emailAlertsConfig,
	jobMailsOn,
	type TelegramAlertsConfig,
	telegramAlertsConfig,
} from "./config.ts";
import { alertNewDigests } from "./events.ts";
import { alertNewJobs } from "./job-alerts.ts";
import { checkPhoneReceipts } from "./phone-deliver.ts";
import { setTelegramWebhook } from "./telegram.ts";
import { alertTopicSummaries } from "./topic-alerts.ts";
import { startWaitingAlerts } from "./waiting-alerts.ts";

const DIGEST_CHECK_MS = 5 * 60 * 1000;

/**
 * What the server log should say on start about mail that will not go out,
 * or null when nothing is missing. Without this line a missing key shows
 * only as mail that never arrives.
 */
export function mailWarning(
	source: Record<string, string | undefined>
): string | null {
	if (!source.USESEND_API_KEY?.trim()) {
		return "[email] USESEND_API_KEY is not set: every mail is skipped (verification, password, welcome, invitations, alerts)";
	}
	const wanted = source[EMAIL_ALERTS_ENV]?.trim() === "true";
	if (wanted && !emailAlertsConfig(source)) {
		return "[email] follow and reply mails are off: they need NEWSLETTER_TOKEN_SECRET (32 characters or more) and BETTER_AUTH_URL";
	}
	return null;
}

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
 * our webhook when TELEGRAM_SET_WEBHOOK=1, and checks for newly sent digests,
 * new jobs and due topic summaries every few minutes, so a restart loses none
 * of them. While both of those channels and the job mails are off it only says
 * what mail will not go out, and sends the reply mails that waited for the post
 * check.
 */
export async function startAlertsInServer(
	source: Record<string, string | undefined> = process.env
): Promise<void> {
	const warning = mailWarning(source);
	if (warning) {
		console.warn(warning);
	}
	startWaitingAlerts();
	if (!(alertsOn(source) || jobMailsOn(source))) {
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
		if (serverStop.stopping()) {
			return;
		}
		serverStop
			.hold("digest alerts", () => alertNewDigests())
			.catch((error: unknown) => {
				const name = error instanceof Error ? error.name : "error";
				console.error(`[alerts] digest check failed: ${name}`);
			});
		alertNewJobs();
		alertTopicSummaries();
		// Drops the phones whose token is dead; does nothing while phones are off.
		checkPhoneReceipts();
	};
	const timer = setInterval(check, DIGEST_CHECK_MS);
	timer.unref?.();
	check();
}
