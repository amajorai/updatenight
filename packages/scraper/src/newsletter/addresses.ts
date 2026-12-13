/**
 * The address rules of the list: what an address may look like, how it is
 * stored, and which mailbox it lands in. Every way onto the list (the form,
 * an account, an import) uses these.
 */

/** The longest address mail systems accept (RFC 5321). */
const MAX_ADDRESS_LENGTH = 254;
const MAX_LOCAL_LENGTH = 64;
/**
 * One strict pattern for an address: the usual characters before the @,
 * and a domain of letters, digits and inner hyphens with a dot. Quoted
 * names, IP literals and spaces are refused: nobody on a newsletter list
 * needs them, and they are how header tricks get in.
 */
const ADDRESS_RE =
	/^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/;

/** An address as it is stored: trimmed and in lower case. */
export function normalizeAddress(raw: string): string {
	return raw.trim().toLowerCase();
}

/** How one mail service spells one mailbox in more than one way. */
interface MailboxRule {
	/** Other domains of the service where the same name is the same mailbox. */
	alsoAt: readonly string[];
	/** The domain the key is written with. */
	domain: string;
	/** The signs of a name the service does not count, when it says so. */
	ignoredInName?: RegExp;
	/** True when "anything@name.<domain>" is the mailbox "name@<domain>". */
	nameInSubdomain?: boolean;
}

const DOTS_RE = /\./g;
const DOTS_UNDERSCORES_HYPHENS_RE = /[._-]/g;
/** One name of a domain: what stands before the first dot. */
const ONE_LABEL_RE = /^[a-z0-9-]+$/;

/**
 * The services whose own help pages say that several addresses are one
 * mailbox, and only what each page says. A service that is not here, and a
 * rule its page does not state, is left alone: folding on a guess could
 * make one mailbox of two real people, and one of them could then close
 * the list to the other with "never send to this address".
 *
 * Looked up on 6 Dec 2026:
 * - Gmail. "Dots don't matter in Gmail addresses"
 *   (support.google.com/mail/answer/7436150) and "Messages sent to
 *   @gmail.com and @googlemail.com are the same."
 *   (support.google.com/mail/answer/10313).
 * - iCloud. "About your @icloud.com, @me.com and @mac.com email addresses"
 *   (support.apple.com/en-gb/HT201771): an older account has the same name
 *   at two or all three domains. Apple says nothing about dots.
 * - Proton. Dots, underscores and hyphens are "treated as transparent by
 *   our service" and "none of these variations can be used for a different
 *   account" (proton.me/support/change-username). An address "can have one
 *   of four email domains" (proton.me/support/addresses-and-aliases); the
 *   same name at proton.me is "reserved indefinitely for you"
 *   (proton.me/blog/protonme-domain) and at pm.me it is the account's
 *   short address (proton.me/support/pm-me-addresses).
 * - Fastmail. "whateveryoulike@alias.domain.tld" is the mailbox of the
 *   alias, one level deep, for a name without a dot or an underscore
 *   (fastmail.help/hc/en-us/articles/360060591053). Its pages do not say
 *   that one name at fastmail.com and fastmail.fm is one mailbox, so each
 *   domain has a rule of its own.
 * - Outlook (outlook.com, hotmail.com, live.com) is not here on purpose:
 *   Microsoft documents only the plus sign, which every domain gets below.
 */
const MAILBOX_RULES: readonly MailboxRule[] = [
	{
		domain: "gmail.com",
		alsoAt: ["googlemail.com"],
		ignoredInName: DOTS_RE,
	},
	{ domain: "icloud.com", alsoAt: ["me.com", "mac.com"] },
	{
		domain: "proton.me",
		alsoAt: ["protonmail.com", "pm.me", "protonmail.ch"],
		ignoredInName: DOTS_UNDERSCORES_HYPHENS_RE,
	},
	{ domain: "fastmail.com", alsoAt: [], nameInSubdomain: true },
	{ domain: "fastmail.fm", alsoAt: [], nameInSubdomain: true },
];

const RULE_OF_DOMAIN: ReadonlyMap<string, MailboxRule> = new Map(
	MAILBOX_RULES.flatMap((rule) =>
		[rule.domain, ...rule.alsoAt].map((domain) => [domain, rule] as const)
	)
);
const SUBDOMAIN_RULES: readonly MailboxRule[] = MAILBOX_RULES.filter(
	(rule) => rule.nameInSubdomain
);

/** The name a service's "anything@name.domain" address stands for. */
function nameInSubdomain(domain: string): string | null {
	for (const rule of SUBDOMAIN_RULES) {
		if (!domain.endsWith(`.${rule.domain}`)) {
			continue;
		}
		const label = domain.slice(0, -rule.domain.length - 1);
		if (ONE_LABEL_RE.test(label)) {
			return `${label}@${rule.domain}`;
		}
	}
	return null;
}

/**
 * The mailbox a stored (normalized) address most likely lands in, as one
 * key for the limits on confirmation emails. Most mail services deliver
 * "name+anything" to "name" (Gmail, Proton, Fastmail and Outlook.com say
 * so in their help pages), and the services of MAILBOX_RULES have more
 * spellings of one inbox, so one inbox has any number of addresses, each a
 * different reader row. The key is only used to count and to refuse: the
 * address as it was typed stays the one that is stored and mailed.
 *
 * The plus sign is cut at every domain. A service that does not cut there
 * only loses by this that two of its mailboxes share one count. Nothing
 * else is folded at a domain that is not in the table. A domain that takes
 * every name is not covered by any key.
 */
export function mailboxKey(address: string): string {
	const at = address.lastIndexOf("@");
	const name = address.slice(0, at);
	const domain = address.slice(at + 1);
	const inSubdomain = nameInSubdomain(domain);
	if (inSubdomain) {
		return inSubdomain;
	}
	const plus = name.indexOf("+");
	// A name that starts with the plus sign has nothing in front to keep.
	const base = plus > 0 ? name.slice(0, plus) : name;
	const rule = RULE_OF_DOMAIN.get(domain);
	if (!rule) {
		return `${base}@${domain}`;
	}
	const counted = rule.ignoredInName
		? base.replaceAll(rule.ignoredInName, "")
		: base;
	// A name made of nothing but ignored signs is kept as typed, so a key
	// always has a name.
	return `${counted || base}@${rule.domain}`;
}

/** Whether a stored (normalized) address is one the list may hold. */
export function isValidAddress(address: string): boolean {
	if (address.length > MAX_ADDRESS_LENGTH) {
		return false;
	}
	const at = address.indexOf("@");
	if (at < 1 || at > MAX_LOCAL_LENGTH) {
		return false;
	}
	return ADDRESS_RE.test(address);
}
