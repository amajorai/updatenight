// Who may change which admin mail address, and the server settings the
// feature runs on. Plain functions over the settings, so they are tested
// without a server.

export interface MailConfig {
	accountId: string;
	token: string;
	zoneId: string;
}

type Settings = Record<string, string | undefined>;

function setting(source: Settings, name: string): string | null {
	const value = source[name]?.trim();
	return value ? value : null;
}

/**
 * The Cloudflare settings, or null while any of them is missing. The feature
 * is hidden and its routes answer 503 until all three are set.
 */
export function readMailConfig(source: Settings): MailConfig | null {
	const token = setting(source, "CLOUDFLARE_EMAIL_ROUTING_TOKEN");
	const zoneId = setting(source, "CLOUDFLARE_ZONE_ID");
	const accountId = setting(source, "CLOUDFLARE_ACCOUNT_ID");
	if (!(token && zoneId && accountId)) {
		return null;
	}
	return { token, zoneId, accountId };
}

/** The lowercased emails of MAIL_OWNER_EMAILS. */
export function parseOwnerEmails(raw: string | undefined): Set<string> {
	return new Set(
		(raw ?? "")
			.split(",")
			.map((email) => email.trim().toLowerCase())
			.filter((email) => email.includes("@"))
	);
}

export interface MailActor {
	email: string;
	id: string;
	role?: string;
}

/** An owner is an admin whose email is listed in MAIL_OWNER_EMAILS. */
export function isMailOwner(actor: MailActor, owners: Set<string>): boolean {
	return actor.role === "admin" && owners.has(actor.email.toLowerCase());
}

/**
 * Admins manage their own address; owners manage every admin's address.
 * Nobody else manages any.
 */
export function canManageMail(
	actor: MailActor,
	targetUserId: string,
	owners: Set<string>
): boolean {
	if (actor.role !== "admin") {
		return false;
	}
	return actor.id === targetUserId || isMailOwner(actor, owners);
}
