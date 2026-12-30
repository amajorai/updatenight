/**
 * Builds what the outreach runners need on the server: settings from the
 * environment, the Mongo store and directory, the SSRF-safe page reader
 * and, only when its secrets exist, the useSend provider.
 */

import type { PageReader } from "@updatenight/scraper/outreach/checks";
import {
	type OutreachEnv,
	type OutreachRuntimeConfig,
	outreachConfigFromEnv,
} from "@updatenight/scraper/outreach/config";
import type { OutreachDirectory } from "@updatenight/scraper/outreach/directory";
import type { FinderSource } from "@updatenight/scraper/outreach/finder";
import { outreachMailProvider } from "@updatenight/scraper/outreach/kill-switch";
import { createOutreachPageReader } from "@updatenight/scraper/outreach/page-reader";
import type { OutreachStore } from "@updatenight/scraper/outreach/store";
import type { MailProvider } from "@updatenight/scraper/outreach/usesend";
import { connectedDb } from "../connected-db.ts";
import { mongoOutreachDirectory } from "./mongo-directory.ts";
import {
	HOLDING_REPLIES,
	messageFromRow,
	mongoOutreachStore,
	replyFromRow,
	targetFromRow,
} from "./mongo-store.ts";
import { LIST_LIMIT, type OutreachLists } from "./service.ts";

export const OUTREACH_ENV_KEYS = [
	"BETTER_AUTH_URL",
	"NEWSLETTER_TOKEN_SECRET",
	"NEWSLETTER_TOKEN_SECRET_PREVIOUS",
	"OUTREACH_FROM",
	"OUTREACH_INBOUND_SECRET",
	"OUTREACH_INBOX_S3_ACCESS_KEY_ID",
	"OUTREACH_INBOX_S3_BUCKET",
	"OUTREACH_INBOX_S3_REGION",
	"OUTREACH_INBOX_S3_SECRET_ACCESS_KEY",
	"OUTREACH_PUBLIC_SITE_URL",
	"OUTREACH_SCHEDULER_ENABLED",
	"OUTREACH_SENDING_APPROVED",
	"OUTREACH_SNS_TOPIC_ARNS",
	"OUTREACH_USESEND_API_KEY",
	"OUTREACH_USESEND_URL",
	"OUTREACH_USESEND_WEBHOOK_SECRET",
] as const satisfies readonly (keyof OutreachEnv)[];

export function outreachConfig(
	source: Record<string, string | undefined> = process.env
): OutreachRuntimeConfig {
	const picked: OutreachEnv = {};
	for (const key of OUTREACH_ENV_KEYS) {
		picked[key] = source[key];
	}
	return outreachConfigFromEnv(picked);
}

export interface OutreachRuntime {
	config: OutreachRuntimeConfig;
	directory: OutreachDirectory;
	finderSource: FinderSource;
	pages: PageReader;
	provider: MailProvider | null;
	store: OutreachStore;
}

export async function outreachRuntime(
	config: OutreachRuntimeConfig = outreachConfig()
): Promise<OutreachRuntime> {
	const [store, { directory, finderSource }] = await Promise.all([
		mongoOutreachStore(),
		mongoOutreachDirectory(config.publicSiteUrl),
	]);
	return {
		config,
		directory,
		finderSource,
		pages: createOutreachPageReader(),
		// useSend only, and every send reads the kill switch first.
		provider: outreachMailProvider({ config, store }),
		store,
	};
}

// biome-ignore lint/suspicious/noExplicitAny: lean Mongo rows are untyped.
type Row = Record<string, any>;

/** The admin view's lists, newest first, addresses only masked. */
export async function readOutreachLists(): Promise<{
	lists: OutreachLists;
	queuedTotal: number;
}> {
	const {
		OutreachEvent,
		OutreachMessage,
		OutreachReply,
		OutreachSuppression,
		OutreachTarget,
	} = await connectedDb();
	const [
		events,
		rejected,
		newestReplies,
		holdingReplies,
		sends,
		suppressions,
		suppressionTotal,
		queuedTotal,
	] = await Promise.all([
		OutreachEvent.find().sort({ at: -1 }).limit(LIST_LIMIT).lean(),
		OutreachTarget.find({ status: { $in: ["rejected", "stopped"] } })
			.sort({ updatedAt: -1 })
			.limit(LIST_LIMIT)
			.lean(),
		OutreachReply.find().sort({ receivedAt: -1 }).limit(LIST_LIMIT).lean(),
		// A reply that holds a follow-up stays in the list, however old it is.
		OutreachReply.find(HOLDING_REPLIES)
			.sort({ receivedAt: -1 })
			.limit(LIST_LIMIT)
			.lean(),
		OutreachMessage.find().sort({ sentAt: -1 }).limit(LIST_LIMIT).lean(),
		OutreachSuppression.find().sort({ at: -1 }).limit(LIST_LIMIT).lean(),
		OutreachSuppression.countDocuments(),
		OutreachTarget.countDocuments({ status: "queued" }),
	]);
	const listed = new Set(
		(newestReplies as Row[]).map(({ _id }) => String(_id))
	);
	const replies = [
		...(newestReplies as Row[]),
		...(holdingReplies as Row[]).filter(({ _id }) => !listed.has(String(_id))),
	];
	return {
		queuedTotal,
		lists: {
			events: (events as Row[]).map((row) => ({
				actorId: row.actorId ?? null,
				at: (row.at as Date).toISOString(),
				detail: row.detail ?? "",
				type: row.type,
			})),
			rejected: (rejected as Row[]).map((row) => {
				const target = targetFromRow(row);
				// The admin view never needs the full address.
				return { ...target, email: target.emailMasked };
			}),
			replies: replies.map((row) => {
				const reply = replyFromRow(row);
				return {
					actions: reply.actions,
					category: reply.category,
					fromMasked: reply.fromMasked,
					handled: reply.handled,
					held: reply.heldTargetIds.length,
					id: reply.id,
					needsPerson: reply.needsPerson,
					receivedAt: reply.receivedAt.toISOString(),
					subject: reply.subject,
					text: reply.text.slice(0, 2000),
				};
			}),
			sends: (sends as Row[]).map((row) => {
				const message = messageFromRow(row);
				return {
					id: message.id,
					kind: message.kind,
					segment: message.segment,
					sentAt: message.sentAt.toISOString(),
					status: message.status,
					subject: message.subject,
					templateId: message.templateId,
					toMasked: message.toMasked,
				};
			}),
			suppressions: (suppressions as Row[]).map((row) => ({
				at: (row.at as Date).toISOString(),
				kind: row.kind,
				masked: row.masked,
				reason: row.reason,
			})),
			suppressionTotal,
		},
	};
}
