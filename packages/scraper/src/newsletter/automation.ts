/**
 * How the newsletter is set and whether it may deliver right now, for the
 * admin page and for every send. Mail to readers (the digests the schedule
 * starts or a restart picks up again, and the confirmation emails that
 * imports queue) needs all of: the send switch, the public switch, a
 * provider, and the token secret. No email goes out with links that do not
 * work: while the public pages are off, the view in browser, settings and
 * confirm links of a reader's email would open a missing page. A test send
 * to the admin or to an internal address needs neither switch. A wrong
 * setting is shown as it is, never guessed.
 */
import {
	NEWSLETTER_PUBLIC_ENV,
	newsletterPublicEnabled,
} from "@updatenight/config/newsletter";
import { readNewsletterTokenKeys } from "@updatenight/db/newsletter-tokens";
import type {
	NewsletterAutomation,
	NewsletterKind,
	NextSendTimes,
} from "@updatenight/types/newsletter";
import {
	DEFAULT_FROM,
	DEFAULT_TIMEZONE,
	loadNewsletterSettings,
	NewsletterConfigError,
	type NewsletterSettings,
} from "./config.ts";
import { forYouEnabled } from "./for-you-switch.ts";
import { providerBlocker } from "./provider.ts";
import { nextPeriod } from "./schedule.ts";

type Env = Record<string, string | undefined>;

export const NO_TOKEN_SECRET =
	"NEWSLETTER_TOKEN_SECRET is not set or is shorter than 32 characters";
export const SEND_SWITCH_OFF = "NEWSLETTER_SEND_ENABLED is not true";
export const PUBLIC_SWITCH_OFF = `${NEWSLETTER_PUBLIC_ENV} is not true, so mail to readers waits until the public newsletter pages are on. Its view in browser, settings and confirm links would open a missing page before that. Issues stay drafts, a send that was going out stays paused and import confirmation emails stay queued`;

/** The schedule when the settings cannot be read: the documented defaults. */
const DEFAULT_SCHEDULE = {
	timezone: DEFAULT_TIMEZONE,
	weeklyDay: 6,
	weeklyHour: 10,
	dailyHour: 20,
} as const;

/** The settings, or the plain message of the setting that is wrong. */
export function readSettings(
	env: Env
): { ok: true; settings: NewsletterSettings } | { error: string; ok: false } {
	try {
		return { ok: true, settings: loadNewsletterSettings(env) };
	} catch (error) {
		if (error instanceof NewsletterConfigError) {
			return { ok: false, error: error.message };
		}
		throw error;
	}
}

/**
 * What stops an email from going out, apart from the send switch: wrong
 * settings, no provider, no token secret. A test send needs these too.
 */
export function deliveryBlockers(env: Env = process.env): string[] {
	const blockers: string[] = [];
	const read = readSettings(env);
	if (!read.ok) {
		blockers.push(read.error);
	}
	const provider = providerBlocker(env);
	if (provider) {
		blockers.push(provider);
	}
	if (!readNewsletterTokenKeys(env)) {
		blockers.push(NO_TOKEN_SECRET);
	}
	return blockers;
}

/**
 * Everything that stops mail to readers; empty when the path is open. The
 * switches come first, the send switch before the public one.
 */
export function sendBlockers(env: Env = process.env): string[] {
	const read = readSettings(env);
	const switches: string[] = [];
	if (!(read.ok && read.settings.sendEnabled)) {
		switches.push(SEND_SWITCH_OFF);
	}
	if (!newsletterPublicEnabled(env)) {
		switches.push(PUBLIC_SWITCH_OFF);
	}
	return [...switches, ...deliveryBlockers(env)];
}

export function newsletterAutomation(
	env: Env = process.env
): NewsletterAutomation {
	const read = readSettings(env);
	const schedule = read.ok ? read.settings : DEFAULT_SCHEDULE;
	return {
		enabled: read.ok && read.settings.enabled,
		from: read.ok ? read.settings.from : DEFAULT_FROM,
		timezone: schedule.timezone,
		weeklyDay: schedule.weeklyDay,
		weeklyHour: schedule.weeklyHour,
		dailyHour: schedule.dailyHour,
		publicEnabled: newsletterPublicEnabled(env),
		sendBlockedBy: sendBlockers(env),
	};
}

/**
 * The next send of each kind after `now`, as ISO times. For You is there
 * only while its switch is on.
 */
export function nextSendTimes(
	now: Date,
	env: Env = process.env
): NextSendTimes {
	const read = readSettings(env);
	const schedule = read.ok ? read.settings : DEFAULT_SCHEDULE;
	const at = (kind: NewsletterKind) =>
		nextPeriod(kind, schedule, now).scheduledAt.toISOString();
	return {
		weekly: at("weekly"),
		daily: at("daily"),
		...(forYouEnabled(env) ? { "for-you": at("for-you") } : {}),
	};
}
