/**
 * Sorts an inbound reply into GTM's categories (REPLIES.md) and says what
 * happens at once. Opt-outs, legal and angry replies, and "where did you
 * get my address" suppress the address and its domain straight away; an
 * angry reply also counts towards the auto-pause. The rest wait for GTM.
 * When unsure, the reply is left for GTM ("other"), never auto-answered.
 */

export type ReplyCategory =
	| "angry"
	| "bounce"
	| "claim"
	| "legal"
	| "money"
	| "opt-out"
	| "other"
	| "out-of-office"
	| "partnership"
	| "press"
	| "what-is"
	| "where-from"
	| "yes";

export interface ReplyInput {
	/** Auto-Submitted header, if any. */
	autoSubmitted: string | null;
	fromLocal: string;
	subject: string;
	text: string;
}

const QUOTE_HEADER_RE =
	/^(?:On .+wrote:|-{2,} ?Original Message ?-{2,}|From: .+)$/im;
const QUOTED_LINE_RE = /^>.*$/gm;
// Phones, Macs and Word type the curly apostrophe by default.
const CURLY_APOSTROPHE_RE = /’/g;

const BOUNCE_LOCALS = new Set(["mailer-daemon", "postmaster"]);
const BOUNCE_SUBJECT_RE =
	/undeliver|delivery status notification|mail delivery (?:failed|failure|subsystem)|returned mail|delivery has failed/i;
const OUT_OF_OFFICE_RE =
	/out of (?:the )?office|auto(?:matic)?[- ]?reply|away from (?:the )?office|on (?:annual |parental )?leave|vacation|limited access to email|autoresponder/i;
const LEGAL_RE =
	/\b(?:gdpr|ccpa|casl|pdpa|pecr|lawyer|attorney|solicitor|legal action|sue you|regulator|data protection|right to erasure|delete my (?:data|information)|data access request|subject access|report (?:you|this) to)\b/i;
const ANGRY_RE =
	/\b(?:spam(?:mer|ming)?|scam|how dare|harass\w*|fuck\w*|shit\w*|stop spamming|reported (?:you|this)|blacklist(?:ed)?|piss\w*)\b/i;
const OPT_OUT_RE =
	/\b(?:no,? thanks?|no thank you|unsubscribe|remove me|take me off|stop (?:emailing|sending|contacting)|^stop\b|do(?: ?not|n't) (?:email|contact|write)|not interested|opt(?:[- ])?out)\b/im;
// The mailto address in List-Unsubscribe opens a mail with only this subject.
const OPT_OUT_SUBJECT_RE =
	/^\s*(?:no,? thanks?|unsubscribe|remove me|stop|opt[- ]?out)[.!]?\s*$/i;
const WHERE_FROM_RE =
	/where (?:did|do) you (?:get|find) (?:my|this|our) (?:e-?mail|address)|how did you get (?:my|this|our) (?:e-?mail|address)/i;
const MONEY_RE =
	/\b(?:price|pricing|cost|discount|sponsor\w*|paid placement|feature us|advertis\w*|budget)\b/i;
const PARTNERSHIP_RE =
	/\b(?:partner\w*|integration|integrate|invest\w*|acqui\w*)\b/i;
const PRESS_RE = /\b(?:journalist|reporter|press inquiry|article|interview)\b/i;
const CLAIM_RE =
	/\b(?:claim|edit|update)\b.*\b(?:page|listing)\b|\bhow do i (?:claim|edit)\b/i;
const WHAT_IS_RE =
	/what is update night|what's update night|is (?:it|this|update night) free|what does it cost/i;
const YES_RE =
	/^\s*(?:yes|yep|yeah|sure|ok(?:ay)?|please do|go ahead|list (?:me|us|it))\b/i;

/** The new part of a reply, without the quoted thread below it. */
export function stripQuoted(text: string): string {
	const header = QUOTE_HEADER_RE.exec(text);
	const top = header ? text.slice(0, header.index) : text;
	return top.replace(QUOTED_LINE_RE, "").trim();
}

/** The category of one reply. */
export function classifyReply(input: ReplyInput): ReplyCategory {
	if (
		BOUNCE_LOCALS.has(input.fromLocal.toLowerCase()) ||
		BOUNCE_SUBJECT_RE.test(input.subject)
	) {
		return "bounce";
	}
	if (OPT_OUT_SUBJECT_RE.test(input.subject)) {
		return "opt-out";
	}
	const auto = input.autoSubmitted?.trim().toLowerCase();
	const text = stripQuoted(input.text).replace(CURLY_APOSTROPHE_RE, "'");
	if (auto && auto !== "no") {
		return "out-of-office";
	}
	// A person may say no and mention their leave in the same mail.
	if (
		!OPT_OUT_RE.test(text) &&
		(OUT_OF_OFFICE_RE.test(input.subject) ||
			OUT_OF_OFFICE_RE.test(text.slice(0, 400)))
	) {
		return "out-of-office";
	}
	const ordered: [RegExp, ReplyCategory][] = [
		[LEGAL_RE, "legal"],
		[ANGRY_RE, "angry"],
		[WHERE_FROM_RE, "where-from"],
		[OPT_OUT_RE, "opt-out"],
		[MONEY_RE, "money"],
		[PARTNERSHIP_RE, "partnership"],
		[PRESS_RE, "press"],
		[WHAT_IS_RE, "what-is"],
		[CLAIM_RE, "claim"],
		[YES_RE, "yes"],
	];
	return ordered.find(([pattern]) => pattern.test(text))?.[1] ?? "other";
}

/** Categories that suppress the address and its domain at once. */
export const SUPPRESSING_CATEGORIES = new Set<ReplyCategory>([
	"angry",
	"bounce",
	"legal",
	"opt-out",
	"where-from",
]);

/** Categories GTM escalates to Jia Wei unsent (REPLIES.md). */
export const ESCALATED_CATEGORIES = new Set<ReplyCategory>([
	"angry",
	"legal",
	"money",
	"other",
	"partnership",
	"press",
]);

/** Replies that count as a reply in the weekly numbers. */
export function countsAsReply(category: ReplyCategory): boolean {
	return category !== "out-of-office" && category !== "bounce";
}
