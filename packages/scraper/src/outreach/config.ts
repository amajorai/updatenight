/**
 * Outreach settings (row OR). Caps, ceilings, the holiday pause and the
 * auto-pause thresholds are GTM's (outreach-1209 TARGETING.md sections 6
 * and 7) as CEO set them on 9 Dec. The ceilings stay under the Singapore
 * Spam Control Act's bulk line (more than 100 in 24 hours, 1,000 in 30 days
 * or 10,000 in a year), so no "<ADV>" label is needed. Raising any of them
 * is Jia Wei's decision and needs the label in every template.
 */
import {
	type NewsletterTokenKeys,
	readNewsletterTokenKeys,
} from "@updatenight/db/newsletter-tokens";

export const MINUTE_MS = 60 * 1000;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;

/** Per-weekday caps by week of sending: week 1, 2, 3, then 4 on. */
export const RAMP_DAILY_CAPS = [20, 25, 30, 40] as const;

export interface OutreachCeilings {
	/** At most this many in any rolling 24 hours. */
	per24h: number;
	/** At most this many in any rolling 30 days. */
	per30d: number;
	/** At most this many in a calendar year (SGT). */
	perYear: number;
}

export const OUTREACH_CEILINGS: OutreachCeilings = {
	per24h: 90,
	per30d: 900,
	perYear: 9500,
};

/** A step up the ramp needs the past week under these. */
export const RAMP_STEP_MAX_BOUNCE_RATE = 0.01;
/** Days at one step before the next step may be taken. */
export const RAMP_STEP_DAYS = 7;

/** A follow-up goes at least this long after the first email. */
export const FOLLOW_UP_MIN_DAYS = 5;
/** One first contact per domain in this many days. */
export const DOMAIN_COOLDOWN_DAYS = 30;
/** No segment takes more than this share of a day's sends. */
export const SEGMENT_DAY_SHARE = 0.6;
/** The source page must have been read this recently before a first send. */
export const SOURCE_MAX_AGE_DAYS = 7;

/** Sends are spaced at random between these, never in a burst. */
export const SEND_SPACING_MIN_MS = 3 * MINUTE_MS;
export const SEND_SPACING_MAX_MS = 9 * MINUTE_MS;

export interface AutoPauseThresholds {
	/** This many angry replies in one SGT day pause. */
	angryRepliesPerDay: number;
	/** Bounce rate above this pauses (0.02 is 2%). */
	bounceRate: number;
	/** The bounce window: the last this many sends. */
	bounceWindow: number;
	/** This many complaints pause: any single one. */
	complaints: number;
	/** A day's bounce rate counts once at least this many were sent. */
	dayMinSample: number;
}

export const AUTO_PAUSE: AutoPauseThresholds = {
	bounceRate: 0.02,
	bounceWindow: 100,
	dayMinSample: 20,
	angryRepliesPerDay: 2,
	complaints: 1,
};

/** The business address every email carries, word for word (CEO, 9 Dec). */
export const BUSINESS_ADDRESS =
	"A Major Pte. Ltd., 71 Ayer Rajah Cres., #02-18, Singapore 139951";

/**
 * The sender of every outreach email and approved reply (CEO 33f88bf7).
 * One config value: OUTREACH_FROM overrides it, nothing else names it.
 */
export const DEFAULT_OUTREACH_FROM =
	'"Jia Wei, Update Night" <jiawei@hello.updatenight.com>';

/** The public site every link in an email points at. */
export const DEFAULT_PUBLIC_SITE_URL = "https://updatenight.com";

export interface OutreachSender {
	/** The address part of `from`, also Reply-To and the opt-out mailbox. */
	address: string;
	/** The From header, display name and address. */
	from: string;
}

/** A shorter secret counts as not set, so nothing weak is trusted. */
export const INBOUND_SECRET_MIN_LENGTH = 32;

const FROM_RE = /^"([^"]+)" <([^<>\s@]+@[^<>\s@]+)>$/;

/** Parses a From header of the form `"Name" <address>`. */
export function parseSender(value: string): OutreachSender {
	const match = FROM_RE.exec(value.trim());
	if (!match?.[2]) {
		throw new Error('OUTREACH_FROM must look like "Name" <address>');
	}
	return { from: value.trim(), address: match[2].toLowerCase() };
}

export interface OutreachEnv {
	BETTER_AUTH_URL?: string;
	NEWSLETTER_TOKEN_SECRET?: string;
	NEWSLETTER_TOKEN_SECRET_PREVIOUS?: string;
	OUTREACH_FROM?: string;
	OUTREACH_INBOUND_SECRET?: string;
	OUTREACH_INBOX_S3_ACCESS_KEY_ID?: string;
	OUTREACH_INBOX_S3_BUCKET?: string;
	OUTREACH_INBOX_S3_REGION?: string;
	OUTREACH_INBOX_S3_SECRET_ACCESS_KEY?: string;
	OUTREACH_PUBLIC_SITE_URL?: string;
	OUTREACH_SCHEDULER_ENABLED?: string;
	OUTREACH_SENDING_APPROVED?: string;
	OUTREACH_SNS_TOPIC_ARNS?: string;
	OUTREACH_USESEND_API_KEY?: string;
	OUTREACH_USESEND_URL?: string;
	OUTREACH_USESEND_WEBHOOK_SECRET?: string;
}

export interface OutreachInboxBucket {
	bucket: string;
	/** Null uses the server's default AWS credentials chain. */
	credentials: { accessKeyId: string; secretAccessKey: string } | null;
	region: string;
}

/** What the signed opt-out link of every outreach email is made from. */
export interface OutreachOptOut {
	keys: NewsletterTokenKeys;
	/** The public https origin of the API, where the link is answered. */
	publicApiUrl: string;
}

export interface OutreachRuntimeConfig {
	/** Signs the received mail the Email Worker posts; null refuses all of it. */
	inboundSecret: string | null;
	/** Where SES receiving stores raw replies; null until Infra sets it. */
	inbox: OutreachInboxBucket | null;
	/** Null without a key or a public https address: then nothing is sent. */
	optOut: OutreachOptOut | null;
	publicSiteUrl: string;
	/** True runs the send tick and the daily finder inside the server. */
	schedulerEnabled: boolean;
	sender: OutreachSender;
	/**
	 * True only once the first real send is approved (Jia Wei, through CEO).
	 * Until then the kill switch cannot be turned off and nothing is sent.
	 */
	sendingApproved: boolean;
	/** SNS topics whose signed messages are accepted (bounces, complaints, inbound mail). */
	snsTopicArns: string[];
	/** Set only when both useSend secrets exist; sending is impossible without it. */
	usesend: { apiKey: string; baseUrl: string } | null;
	usesendWebhookSecret: string | null;
}

function trimmed(value: string | undefined): string | undefined {
	const text = value?.trim();
	return text ? text : undefined;
}

function optOutFromEnv(source: OutreachEnv): OutreachOptOut | null {
	const keys = readNewsletterTokenKeys({
		NEWSLETTER_TOKEN_SECRET: source.NEWSLETTER_TOKEN_SECRET,
		NEWSLETTER_TOKEN_SECRET_PREVIOUS: source.NEWSLETTER_TOKEN_SECRET_PREVIOUS,
	});
	const api = trimmed(source.BETTER_AUTH_URL);
	if (!(keys && api && URL.canParse(api))) {
		return null;
	}
	const url = new URL(api);
	return url.protocol === "https:" ? { keys, publicApiUrl: url.origin } : null;
}

/** The runtime settings from the server's environment. */
export function outreachConfigFromEnv(
	source: OutreachEnv
): OutreachRuntimeConfig {
	const baseUrl = trimmed(source.OUTREACH_USESEND_URL);
	const apiKey = trimmed(source.OUTREACH_USESEND_API_KEY);
	const site = trimmed(source.OUTREACH_PUBLIC_SITE_URL);
	const bucket = trimmed(source.OUTREACH_INBOX_S3_BUCKET);
	const region = trimmed(source.OUTREACH_INBOX_S3_REGION);
	const keyId = trimmed(source.OUTREACH_INBOX_S3_ACCESS_KEY_ID);
	const secret = trimmed(source.OUTREACH_INBOX_S3_SECRET_ACCESS_KEY);
	const inboundSecret = trimmed(source.OUTREACH_INBOUND_SECRET);
	return {
		inboundSecret:
			inboundSecret && inboundSecret.length >= INBOUND_SECRET_MIN_LENGTH
				? inboundSecret
				: null,
		inbox:
			bucket && region
				? {
						bucket,
						region,
						credentials:
							keyId && secret
								? { accessKeyId: keyId, secretAccessKey: secret }
								: null,
					}
				: null,
		optOut: optOutFromEnv(source),
		schedulerEnabled: trimmed(source.OUTREACH_SCHEDULER_ENABLED) === "true",
		sendingApproved: trimmed(source.OUTREACH_SENDING_APPROVED) === "true",
		sender: parseSender(trimmed(source.OUTREACH_FROM) ?? DEFAULT_OUTREACH_FROM),
		publicSiteUrl: new URL(site ?? DEFAULT_PUBLIC_SITE_URL).origin,
		snsTopicArns: (source.OUTREACH_SNS_TOPIC_ARNS ?? "")
			.split(",")
			.map((arn) => arn.trim())
			.filter(Boolean),
		usesend: baseUrl && apiKey ? { baseUrl, apiKey } : null,
		usesendWebhookSecret:
			trimmed(source.OUTREACH_USESEND_WEBHOOK_SECRET) ?? null,
	};
}
