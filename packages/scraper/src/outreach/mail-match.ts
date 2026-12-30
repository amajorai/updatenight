/**
 * Finds the project a reply is about when it comes from an address we never
 * wrote to: a founder who answers from another mailbox, a colleague, a
 * forward. First by the mail it answers, then by its subject, and only when
 * exactly one project fits. Otherwise the follow-ups it could be about wait,
 * and a person looks at the reply.
 */
import { emailDomain, hashEmail } from "./address.ts";
import type { ParsedMail } from "./mime.ts";
import type { OutreachStore } from "./store.ts";
import { suppressAddress } from "./suppression.ts";
import type { OutreachTarget, SuppressionReason } from "./types.ts";

/**
 * Follow-ups one reply can hold. Anybody can write to us and claim to answer
 * any mail, so one mail never stops more than these.
 */
export const MAX_HELD = 5;
/** Mails looked at for one subject or one thread. */
const MAX_MATCHES = 50;
const MAX_THREAD_IDS = 20;
/** Waiting follow-ups looked through for one the reply names. */
const HINT_POOL = 500;
/** A notice this far from our own send is about another mail. */
const SAME_SEND_MS = 60 * 60 * 1000;

// SES makes the Message-ID from its own id, in every region:
// <id@email.amazonses.com> or <id@us-west-2.amazonses.com>.
const SES_MESSAGE_ID_RE =
	/<?([a-z0-9-]{16,100})@(?:[a-z0-9-]+\.)?amazonses\.com(?![\w.-])/gi;
const REPLY_PREFIX_RE =
	/^\s*(?:\[[^\]]{1,40}\]\s*|(?:re|aw|sv|vs|antw|fwd?|wg|tr|rv|ref|odp|enc)(?:\[\d+\])?\s*[:：]\s*)/i;
const SPACES_RE = /\s+/g;
const QUOTE_MARKS_RE = /^[>\s]+/gm;
const CURLY_APOSTROPHE_RE = /’/g;
const WORD_CHAR_RE = /[\p{L}\p{N}]/u;

type AnsweringMail = Pick<
	ParsedMail,
	"inReplyTo" | "references" | "subject" | "text"
>;

/** The SES ids in an In-Reply-To or References header, the newest first. */
export function sesIdsIn(header: string | null): string[] {
	const ids = [...(header ?? "").matchAll(SES_MESSAGE_ID_RE)].map((match) =>
		(match[1] ?? "").toLowerCase()
	);
	return [...new Set(ids.reverse())].slice(0, MAX_THREAD_IDS);
}

/** A subject without the marks that replies and forwards put before it. */
export function threadSubject(subject: string): string {
	let clean = subject.replace(SPACES_RE, " ").trim();
	let before = "";
	while (clean !== before) {
		before = clean;
		clean = clean.replace(REPLY_PREFIX_RE, "").trim();
	}
	return clean;
}

async function targetsOf(
	store: OutreachStore,
	messages: { targetId: string }[]
): Promise<OutreachTarget[]> {
	const ids = [...new Set(messages.map((message) => message.targetId))];
	const targets = await Promise.all(ids.map((id) => store.getTarget(id)));
	return targets.filter((target) => target !== null);
}

/** Every project the reply can be about, the one mailed last first. */
async function answeredTargets(
	store: OutreachStore,
	mail: AnsweringMail
): Promise<OutreachTarget[]> {
	for (const header of [mail.inReplyTo, mail.references]) {
		const ids = sesIdsIn(header);
		const targets =
			ids.length > 0
				? await targetsOf(
						store,
						await store.findMessagesByMailIds(ids, MAX_MATCHES)
					)
				: [];
		if (targets.length > 0) {
			return targets;
		}
	}
	const subject = threadSubject(mail.subject);
	return subject
		? targetsOf(store, await store.findMessagesBySubject(subject, MAX_MATCHES))
		: [];
}

/** A no from another address stops the project itself, like its own no. */
async function suppressProject(
	store: OutreachStore,
	target: OutreachTarget,
	reason: SuppressionReason
): Promise<void> {
	if (hashEmail(target.email) === target.emailHash) {
		await suppressAddress(store, {
			by: null,
			email: target.email,
			reason,
			withDomain: true,
		});
	} else {
		// Only the masked address is left, so there is nothing to mail.
		await store.stopTargets({ emailHash: target.emailHash });
	}
}

/** True when `name` is in the text as a whole word. Both in lower case. */
function names(text: string, name: string): boolean {
	let at = name ? text.indexOf(name) : -1;
	while (at !== -1) {
		const around = [text.charAt(at - 1), text.charAt(at + name.length)];
		if (!around.some((char) => WORD_CHAR_RE.test(char))) {
			return true;
		}
		at = text.indexOf(name, at + 1);
	}
	return false;
}

const plain = (text: string) =>
	text
		.replace(QUOTE_MARKS_RE, " ")
		.replace(CURLY_APOSTROPHE_RE, "'")
		.replace(SPACES_RE, " ")
		.toLowerCase();

/**
 * Says of a project whether the reply points at it: sent from its domain,
 * its address or our "why you get this" line in the quoted mail, or its name
 * in the subject.
 */
function pointsAt(mail: AnsweringMail, from: string) {
	const text = plain(mail.text);
	const subject = plain(mail.subject);
	const domain = emailDomain(from);
	return (target: OutreachTarget) =>
		target.domain === domain ||
		names(text, target.email.toLowerCase()) ||
		[target.project, target.company].some(
			(name) =>
				name && names(text, `${plain(name)}'s website lists this address`)
		) ||
		names(subject, plain(target.project).trim());
}

/**
 * The follow-ups that wait because this reply could be about them: of the
 * projects that fit, or when none fits, of those it points at.
 */
async function followUpsToHold(
	store: OutreachStore,
	input: {
		fits: OutreachTarget[];
		from: string;
		mail: AnsweringMail;
		now: Date;
	}
): Promise<{ held: OutreachTarget[]; more: number }> {
	const isMeant = pointsAt(input.mail, input.from);
	const waiting =
		input.fits.length > 0
			? input.fits.filter(
					(target) => target.status === "contacted" && !target.followUpSentAt
				)
			: await store.listFollowUpsDue(input.now, HINT_POOL);
	const meant = waiting.filter(isMeant);
	const ordered =
		input.fits.length > 0
			? [...meant, ...waiting.filter((target) => !meant.includes(target))]
			: meant;
	const held = ordered.slice(0, MAX_HELD);
	return { held, more: ordered.length - held.length };
}

const label = (target: OutreachTarget) =>
	`${target.project} (${target.emailMasked})`;

export interface ReplyPlace {
	/** What happened at once, for the inbox. */
	actions: string[];
	heldTargetIds: string[];
	needsPerson: boolean;
	target: OutreachTarget | null;
}

/**
 * Finds the project of a reply from an unknown address and, when it is a no
 * (`reason`), stops it. Without one single project, follow-ups wait instead.
 */
export async function placeReply(
	store: OutreachStore,
	input: {
		from: string;
		mail: AnsweringMail;
		now: Date;
		reason: SuppressionReason | undefined;
	}
): Promise<ReplyPlace> {
	const fits = await answeredTargets(store, input.mail);
	const [target] = fits;
	if (target && fits.length === 1) {
		const actions = [`matched to ${label(target)}`];
		if (input.reason) {
			await suppressProject(store, target, input.reason);
			actions.push(`suppressed ${label(target)} and its domain`);
		}
		return { actions, heldTargetIds: [], needsPerson: false, target };
	}
	const { held, more } = await followUpsToHold(store, { ...input, fits });
	const actions: string[] = [];
	if (held.length > 0) {
		actions.push(`follow-ups held: ${held.map(label).join(", ")}`);
	}
	if (more > 0) {
		actions.push(`${more} more could be meant and are not held`);
	}
	return {
		actions,
		heldTargetIds: held.map(({ id }) => id),
		needsPerson: true,
		target: null,
	};
}

function record(value: unknown): Record<string, unknown> | null {
	return typeof value === "object" && value !== null && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: null;
}

/** The useSend id that useSend puts in the headers of each mail it sends. */
function providerIdOf(mail: Record<string, unknown>): string | null {
	const headers = Array.isArray(mail.headers) ? mail.headers : [];
	const found = headers
		.map(record)
		.find(
			(header) => String(header?.name).toLowerCase() === "x-usesend-email-id"
		);
	return typeof found?.value === "string" ? found.value : null;
}

/**
 * Learns the Message-ID of a mail we sent. useSend gives us only its own id,
 * but each SES notice about a sent mail has the id that its Message-ID, and
 * so the In-Reply-To of an answer, is made of.
 */
export async function noteSentMailId(
	store: OutreachStore,
	notification: unknown
): Promise<void> {
	const body = record(notification);
	const mail = record(body?.mail);
	const type = body?.notificationType ?? body?.eventType;
	if (!mail || type === "Received" || typeof mail.messageId !== "string") {
		return;
	}
	const providerId = providerIdOf(mail);
	let message = providerId
		? await store.findMessageByProviderId(providerId)
		: null;
	const to = Array.isArray(mail.destination) ? mail.destination[0] : null;
	if (!(providerId || message) && typeof to === "string") {
		const latest = await store.latestMessageTo(hashEmail(to));
		const sentAt = Date.parse(String(mail.timestamp));
		// Update Night writes other mail too: only the one of that hour counts.
		message =
			latest && Math.abs(latest.sentAt.getTime() - sentAt) < SAME_SEND_MS
				? latest
				: null;
	}
	if (message && !message.mailId) {
		await store.updateMessage(message.id, {
			mailId: mail.messageId.toLowerCase(),
		});
	}
}
