/**
 * GTM's template rules (outreach-1209 check_templates.py), ported. They run
 * on every template in tests and on every rendered email right before it
 * is sent; an email that fails is skipped, never sent.
 */

const PLACEHOLDER_RE = /\{([a-z0-9_]+)\}/g;
const ANY_PLACEHOLDER_RE = /\{[a-z0-9_]+\}|\[if [a-z0-9_]+\]/;
const TEMPLATE_LINK_RE =
	/https?:\/\/|\{[a-z0-9_]*_url\}|\b[a-z0-9-]+\.(?:com|org|net|io|dev|ai|app|sg)\b/gi;
const URL_RE = /https?:\/\/\S+/gi;
const BARE_DOMAIN_RE = /\b[a-z0-9-]+\.(?:com|org|net|io|dev|ai|app|sg)\b/gi;
const HTML_RE = /<[a-z/!][^>]*>/i;
const TITLE_RE = /Jia Wei, founder|Founder, Update Night|Jia Wei Ng/i;
const FAKE_RE_RE = /^re:/i;
const BANNED_CHARS: Record<string, string> = {
	"—": "em dash",
	"–": "en dash",
	"‘": "curly quote",
	"’": "curly quote",
	"“": "curly quote",
	"”": "curly quote",
};

export const OPT_OUT_LINE = 'Reply "no thanks"';
export const ADDRESS_LINE = "71 Ayer Rajah Cres., #02-18, Singapore 139951";
export const INTRO_LINE = "I'm Jia Wei from Update Night";
const MAX_SUBJECT = 60;
const PLACEHOLDER_ESTIMATE = "x".repeat(20);

function commonProblems(text: string, subject: string | null): string[] {
	const problems: string[] = [];
	const labels = new Set<string>();
	for (const [char, label] of Object.entries(BANNED_CHARS)) {
		if (text.includes(char) || subject?.includes(char)) {
			labels.add(label);
		}
	}
	problems.push(...labels);
	if (HTML_RE.test(text)) {
		problems.push("HTML tag");
	}
	if (!text.includes(OPT_OUT_LINE)) {
		problems.push("no opt-out line");
	}
	if (TITLE_RE.test(text)) {
		problems.push("surname or title Jia Wei didn't give");
	}
	if (!text.includes(ADDRESS_LINE)) {
		problems.push("no business address");
	}
	if (subject !== null) {
		if (!subject.trim()) {
			problems.push("empty subject");
		}
		if (FAKE_RE_RE.test(subject.trim())) {
			problems.push("fake Re: subject");
		}
	}
	return problems;
}

/**
 * The rules on a template before fill-in, as check_templates.py runs them.
 * `subject` is null for replies, which keep the thread's subject.
 */
export function checkTemplate(input: {
	body: string;
	footer: string;
	subject: string | null;
}): string[] {
	const problems: string[] = [];
	if (!input.body.includes("{footer}")) {
		problems.push("no footer");
	}
	const full = input.body.replaceAll("{footer}", input.footer);
	problems.push(...commonProblems(full, input.subject));
	const links = full.match(TEMPLATE_LINK_RE)?.length ?? 0;
	if (links > 1) {
		problems.push(`${links} links (max 1)`);
	}
	if (input.subject) {
		const estimate = input.subject.replace(
			PLACEHOLDER_RE,
			PLACEHOLDER_ESTIMATE
		).length;
		if (estimate > MAX_SUBJECT) {
			problems.push(`subject may exceed 60 chars (${estimate})`);
		}
	}
	return problems;
}

/** Links in a filled-in email: each URL once, plus bare domains outside them. */
export function countLinks(text: string): number {
	const urls = text.match(URL_RE)?.length ?? 0;
	const rest = text.replace(URL_RE, " ");
	return urls + (rest.match(BARE_DOMAIN_RE)?.length ?? 0);
}

/**
 * The rules on a filled-in email, right before sending. Besides GTM's
 * rules: nothing left unfilled, the exact footer at the end, the intro
 * line in first emails, and a real subject of at most 60 characters.
 */
export function checkRendered(input: {
	body: string;
	footer: string;
	kind: "first" | "followup" | "reply";
	subject: string;
}): string[] {
	const isReply = input.kind === "reply";
	const problems = commonProblems(input.body, isReply ? null : input.subject);
	if (
		ANY_PLACEHOLDER_RE.test(input.body) ||
		ANY_PLACEHOLDER_RE.test(input.subject)
	) {
		problems.push("unfilled placeholder");
	}
	const links = countLinks(input.body);
	if (links > 1) {
		problems.push(`${links} links (max 1)`);
	}
	if (!input.body.endsWith(input.footer)) {
		problems.push("footer not word for word at the end");
	}
	if (input.kind === "first" && !input.body.includes(INTRO_LINE)) {
		problems.push("no intro line");
	}
	if (!isReply && input.subject.length > MAX_SUBJECT) {
		problems.push(`subject over 60 chars (${input.subject.length})`);
	}
	return problems;
}
