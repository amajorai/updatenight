/**
 * Received mail of hello.updatenight.com. Cloudflare Email Routing hands it
 * to our Email Worker, which posts the raw message (inbound-mail.ts). With SES
 * receiving, SES stores the raw message in S3 and notifies through SNS, or
 * puts the message in the notification itself. Either way the raw mail is
 * read, parsed, sorted into GTM's reply categories, and kept with the fewest
 * fields the inbox needs. Opt-outs and the like suppress at once; the rest
 * wait for GTM. A reply from an address we never wrote to is matched to its
 * project first (mail-match.ts).
 */
import {
	emailDomain,
	hashEmail,
	isValidSyntax,
	maskAddresses,
	maskEmail,
	splitAddress,
} from "./address.ts";
import { applyFeedback } from "./feedback.ts";
import { placeReply } from "./mail-match.ts";
import { headerAddress, parseMime } from "./mime.ts";
import { enforceAutoPause } from "./pause-check.ts";
import {
	classifyReply,
	countsAsReply,
	type ReplyCategory,
	SUPPRESSING_CATEGORIES,
} from "./reply-classify.ts";
import type { InboxReply, OutreachStore } from "./store.ts";
import { suppressAddress } from "./suppression.ts";
import type { SuppressionReason } from "./types.ts";

/** Where raw received mail is read from. Tests pass fixtures. */
export interface InboundSource {
	readObject(location: { bucket: string; key: string }): Promise<Uint8Array>;
}

const FINAL_RECIPIENT_RE =
	/^(?:Final|Original)-Recipient:\s*rfc822;\s*<?([^\s<>]+@[^\s<>]+)>?/gim;

const SUPPRESS_REASONS: Partial<Record<ReplyCategory, SuppressionReason>> = {
	angry: "angry",
	legal: "legal",
	"opt-out": "opt-out",
	"where-from": "where-from",
};

export type ReceivedMail =
	| {
			inboundId: string;
			kind: "s3";
			location: { bucket: string; key: string };
			spam: boolean;
			virus: boolean;
	  }
	| {
			inboundId: string;
			kind: "inline";
			raw: Uint8Array;
			spam: boolean;
			virus: boolean;
	  };

function record(value: unknown): Record<string, unknown> | null {
	return typeof value === "object" && value !== null && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: null;
}

function text(value: unknown): string | null {
	return typeof value === "string" && value !== "" ? value : null;
}

function verdictFailed(receipt: Record<string, unknown> | null, key: string) {
	return record(receipt?.[key])?.status === "FAIL";
}

/** The received mail an SES `Received` notification points at, or null. */
export function sesReceived(message: unknown): ReceivedMail | null {
	const body = record(message);
	const type = body?.notificationType ?? body?.eventType;
	if (type !== "Received") {
		return null;
	}
	const receipt = record(body?.receipt);
	const action = record(receipt?.action);
	const inboundId = text(record(body?.mail)?.messageId);
	if (!(inboundId && action)) {
		return null;
	}
	const spam = verdictFailed(receipt, "spamVerdict");
	const virus = verdictFailed(receipt, "virusVerdict");
	if (action.type === "S3") {
		const bucket = text(action.bucketName);
		const key = text(action.objectKey);
		return bucket && key
			? { kind: "s3", inboundId, location: { bucket, key }, spam, virus }
			: null;
	}
	const content = text(body?.content);
	if (action.type === "SNS" && content) {
		const raw =
			action.encoding === "BASE64"
				? new Uint8Array(Buffer.from(content, "base64"))
				: new Uint8Array(Buffer.from(content, "utf8"));
		return { kind: "inline", inboundId, raw, spam, virus };
	}
	return null;
}

/** The bounced addresses a delivery report names. */
export function reportRecipients(reportText: string): string[] {
	const found = new Set<string>();
	for (const match of reportText.matchAll(FINAL_RECIPIENT_RE)) {
		const address = (match[1] ?? "").toLowerCase();
		if (isValidSyntax(address)) {
			found.add(address);
		}
	}
	return [...found];
}

export interface IngestResult {
	category: ReplyCategory | null;
	reply: InboxReply | null;
	status: "duplicate" | "dropped" | "stored";
}

/** Reads, sorts and stores one received mail, then acts on it. */
export async function ingestReceived(
	deps: { now: Date; source: InboundSource; store: OutreachStore },
	mail: ReceivedMail
): Promise<IngestResult> {
	const { store, now } = deps;
	if (await store.findReplyByInboundId(mail.inboundId)) {
		return { status: "duplicate", reply: null, category: null };
	}
	if (mail.virus) {
		await store.logEvent("inbound-dropped", "virus verdict FAIL");
		return { status: "dropped", reply: null, category: null };
	}
	const raw =
		mail.kind === "s3" ? await deps.source.readObject(mail.location) : mail.raw;
	const parsed = parseMime(raw);
	const from = headerAddress(parsed.from);
	if (!(from && isValidSyntax(from))) {
		await store.logEvent("inbound-dropped", "no sender address");
		return { status: "dropped", reply: null, category: null };
	}
	const category = classifyReply({
		autoSubmitted: parsed.autoSubmitted,
		fromLocal: splitAddress(from).local,
		subject: parsed.subject,
		text: parsed.text,
	});
	const fromHash = hashEmail(from);
	const known =
		category === "bounce" ? null : await store.findTargetByHash(fromHash);
	const actions: string[] = mail.spam ? ["ses-spam-verdict"] : [];

	if (category === "bounce") {
		const bounced = reportRecipients(parsed.text);
		if (bounced.length > 0) {
			await applyFeedback(
				store,
				{
					kind: "bounce",
					permanent: true,
					providerId: null,
					recipients: bounced,
					source: "ses",
				},
				now
			);
			actions.push(`bounce report: ${bounced.length} address(es) suppressed`);
		}
	}
	const reason = SUPPRESS_REASONS[category];
	if (reason) {
		await suppressAddress(store, {
			by: null,
			email: from,
			reason,
			withDomain: true,
		});
		actions.push(`suppressed ${maskEmail(from)} and ${emailDomain(from)}`);
	}
	const place =
		known || !countsAsReply(category)
			? { actions: [], heldTargetIds: [], needsPerson: false, target: known }
			: await placeReply(store, { from, mail: parsed, now, reason });
	const { target } = place;
	actions.push(...place.actions);
	if (
		target &&
		countsAsReply(category) &&
		!SUPPRESSING_CATEGORIES.has(category) &&
		target.status === "contacted"
	) {
		await store.updateTarget(target.id, { status: "done" });
		actions.push("follow-up cancelled");
	}

	const reply = await store.insertReply({
		inboundId: mail.inboundId,
		receivedAt: now,
		fromHash,
		fromMasked: maskEmail(from),
		subject: maskAddresses(parsed.subject).slice(0, 300),
		text: maskAddresses(parsed.text),
		messageIdHeader: parsed.messageId,
		references: parsed.references,
		category,
		targetId: target?.id ?? null,
		heldTargetIds: place.heldTargetIds,
		needsPerson: place.needsPerson,
		actions,
	});
	await store.logEvent("reply", `${reply.fromMasked}: ${category}`);
	if (category === "angry") {
		await enforceAutoPause(store, now);
	}
	return { status: "stored", reply, category };
}
