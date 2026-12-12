// The checks on what an admin types: the handle of the address and the inbox
// it forwards to. Plain functions, so the route and its tests share them.

/** The domain every admin address is on. */
export const MAIL_DOMAIN = "updatenight.com";

/**
 * Role and system names that no admin may take as a handle: the RFC 2142
 * mailboxes, the addresses mail systems and the site use, and shared inboxes.
 */
export const RESERVED_HANDLES: ReadonlySet<string> = new Set([
	"abuse",
	"admin",
	"administrator",
	"billing",
	"bounce",
	"bounces",
	"contact",
	"dmarc",
	"ftp",
	"hello",
	"help",
	"hostmaster",
	"info",
	"legal",
	"mail",
	"mailer-daemon",
	"marketing",
	"news",
	"newsletter",
	"no-reply",
	"noc",
	"noreply",
	"notifications",
	"outreach",
	"postmaster",
	"press",
	"privacy",
	"root",
	"sales",
	"security",
	"sponsors",
	"support",
	"team",
	"updatenight",
	"usenet",
	"uucp",
	"webmaster",
	"www",
]);

export const HANDLE_MIN = 2;
export const HANDLE_MAX = 32;

// Lowercase letters, digits, dots, hyphens and underscores; a letter or digit
// at each end, and no two signs in a row.
const HANDLE_SHAPE = /^[a-z0-9]+(?:[._-][a-z0-9]+)*$/;
// A plain address check; Cloudflare checks the rest when it sends its mail.
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DESTINATION_MAX = 90;

export type Checked =
	| { ok: true; value: string }
	| { error: string; ok: false };

export function normalizeHandle(input: string): string {
	return input.trim().toLowerCase();
}

/** The handle, lowercased, or why it cannot be used. */
export function checkHandle(input: unknown): Checked {
	if (typeof input !== "string") {
		return { ok: false, error: "Enter a handle." };
	}
	const value = normalizeHandle(input);
	if (value.length < HANDLE_MIN || value.length > HANDLE_MAX) {
		return {
			ok: false,
			error: `A handle has ${HANDLE_MIN} to ${HANDLE_MAX} characters.`,
		};
	}
	if (!HANDLE_SHAPE.test(value)) {
		return {
			ok: false,
			error:
				"Use letters, digits, dots, hyphens or underscores, with a letter or digit at each end.",
		};
	}
	if (RESERVED_HANDLES.has(value)) {
		return { ok: false, error: `${value}@${MAIL_DOMAIN} is reserved.` };
	}
	return { ok: true, value };
}

/** The inbox to forward to, lowercased, or why it cannot be used. */
export function checkDestination(input: unknown): Checked {
	if (typeof input !== "string") {
		return { ok: false, error: "Enter the address to forward to." };
	}
	const value = input.trim().toLowerCase();
	if (value.length > DESTINATION_MAX || !EMAIL_SHAPE.test(value)) {
		return { ok: false, error: "Enter a valid email address to forward to." };
	}
	const domain = value.slice(value.lastIndexOf("@") + 1);
	if (domain === MAIL_DOMAIN || domain.endsWith(`.${MAIL_DOMAIN}`)) {
		return {
			ok: false,
			error: `Forward to an inbox outside ${MAIL_DOMAIN}, such as your Gmail.`,
		};
	}
	return { ok: true, value };
}

export function mailAddress(handle: string): string {
	return `${handle}@${MAIL_DOMAIN}`;
}
