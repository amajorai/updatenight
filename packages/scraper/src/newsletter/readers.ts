/**
 * What a reader does with a link or a form: subscribe (double opt-in),
 * confirm, read and change the cadences, unsubscribe. The signed token is
 * the only key a reader without an account has, so every function checks
 * it here (signature, purpose, expiry) and then reads the row as it is
 * stored now. Members signed in to the site go through members.ts.
 *
 * Nothing here logs a token, a secret or an address. An answer never says
 * whether an address was on the list before.
 */
import {
	NewsletterDelivery,
	NewsletterIssue,
	NewsletterSubscriber,
} from "@updatenight/db";
import { isDuplicateKeyError } from "@updatenight/db/duplicate-key";
import {
	type NewsletterTokenClaims,
	type NewsletterTokenPurpose,
	readNewsletterTokenKeys,
	verifyNewsletterToken,
} from "@updatenight/db/newsletter-tokens";
import type { SubscriberPreferences } from "@updatenight/types/newsletter";
import { isValidAddress, normalizeAddress } from "./addresses.ts";
import {
	loadNewsletterSettings,
	NewsletterConfigError,
	type NewsletterSettings,
} from "./config.ts";
import {
	type ConfirmationServices,
	logConfirmationFailure,
	requestConfirmation,
} from "./confirmation-requests.ts";
import { forYouEnabled } from "./for-you-switch.ts";
import { freeOfGoneAccount } from "./gone-accounts.ts";
import { mailboxOpen, reopenMailbox } from "./mailbox-limits.ts";
import { type NewsletterProvider, newsletterProvider } from "./provider.ts";
import {
	accountIncludesDaily,
	type CadenceChange,
	cadenceUpdate,
	isFinal,
	maskAddress,
	preferencesOf,
	READER_FIELDS,
	type ReaderRow,
} from "./reader-state.ts";
import { leaveList, writeCadenceUpdate } from "./reader-writes.ts";

type Env = Record<string, string | undefined>;

const SOURCE_DETAIL_RE = /^[a-z0-9-]{1,40}$/;

export type ReaderFailure =
	| "bad_address"
	| "expired"
	| "invalid"
	| "plan"
	| "unavailable";

export type ReaderResult<T> =
	| { ok: true; value: T }
	| { ok: false; reason: ReaderFailure };

export interface ReaderDeps {
	env?: Env;
	/**
	 * Takes the work that goes on after the answer (the confirmation email
	 * of the form). Nobody waits for it by default; a test does.
	 */
	later?: (work: Promise<unknown>) => void;
	now?: Date;
	/** The mail provider; by default the one the settings name. */
	provider?: NewsletterProvider | null;
}

export type ReaderServices = ConfirmationServices;

const refuse = <T>(reason: ReaderFailure): ReaderResult<T> => ({
	ok: false,
	reason,
});
const done = <T>(value: T): ReaderResult<T> => ({ ok: true, value });

/**
 * The signing keys, the settings and the provider, or null when one of them
 * is missing or wrong. Without them no confirmation can be sent, so the
 * caller answers "unavailable" before it writes anything.
 */
export function readerServices(deps: ReaderDeps = {}): ReaderServices | null {
	const env = deps.env ?? process.env;
	const keys = readNewsletterTokenKeys(env);
	if (!keys) {
		return null;
	}
	let settings: NewsletterSettings;
	try {
		settings = loadNewsletterSettings(env);
	} catch (error) {
		if (error instanceof NewsletterConfigError) {
			return null;
		}
		throw error;
	}
	const provider =
		deps.provider === undefined ? newsletterProvider(env) : deps.provider;
	return provider ? { keys, settings, provider } : null;
}

/** The checked claims of a token, or why it was refused. */
function claimsOf(
	token: unknown,
	purpose: NewsletterTokenPurpose,
	deps: ReaderDeps
): ReaderResult<NewsletterTokenClaims> {
	const verdict = verifyNewsletterToken(
		readNewsletterTokenKeys(deps.env ?? process.env),
		token,
		purpose,
		deps.now ?? new Date()
	);
	if (verdict.ok) {
		return done(verdict.claims);
	}
	if (verdict.reason === "not_configured") {
		return refuse("unavailable");
	}
	return refuse(verdict.reason === "expired" ? "expired" : "invalid");
}

function findReader(id: unknown): Promise<ReaderRow | null> {
	return NewsletterSubscriber.findById(id)
		.select(READER_FIELDS)
		.lean<ReaderRow | null>();
}

/** Where a request for the confirmation email came from. */
export interface ConfirmationOrigin {
	/** The form of the site, or the settings of an account. */
	source: "account" | "site";
	/** Which form of the site, "home-rail" and so on. */
	sourceDetail?: string;
}

/**
 * The row a confirmation email may go to, or the row as it is (or null)
 * when none may.
 *
 * A row the list already has is never changed here, whatever its source: a
 * reader who unsubscribed, bounced or complained gets no email because
 * somebody typed their address into a form that is open to everybody. They
 * come back only with proof of the address: a manage link from an email
 * they already have (updateReaderPreferences), or as the signed-in owner of
 * the verified address (members.ts).
 *
 * Nothing is made for a mailbox that cannot get an email now (its owner
 * said no, it is full, or it was mailed a moment ago under any spelling):
 * a caller could otherwise pile up one row per spelling of a mailbox that
 * will never hear of them.
 */
async function pendingRowFor(
	email: string,
	origin: ConfirmationOrigin,
	now: Date
): Promise<ReaderRow | null> {
	const existing = await NewsletterSubscriber.findOne({ email })
		.select(READER_FIELDS)
		.lean<ReaderRow | null>();
	if (existing || !(await mailboxOpen(email, now))) {
		return existing;
	}
	try {
		const created = await NewsletterSubscriber.create({
			email,
			status: "pending",
			weekly: true,
			daily: false,
			source: origin.source,
			...(origin.sourceDetail ? { sourceDetail: origin.sourceDetail } : {}),
		});
		return {
			_id: created._id,
			email,
			status: "pending",
			weekly: true,
			daily: false,
		};
	} catch (error) {
		// Two requests for one new address at once: the other one made it.
		if (isDuplicateKeyError(error)) {
			return NewsletterSubscriber.findOne({ email })
				.select(READER_FIELDS)
				.lean<ReaderRow | null>();
		}
		throw error;
	}
}

/**
 * Asks the owner of an address to confirm the weekly digest, for a caller
 * who did not prove the address is theirs (the form, and an account whose
 * address is not verified). A new address becomes pending and gets the
 * confirmation email, and one that is still pending gets it again within
 * the limits. Every other address the list has is left alone and gets no
 * email: active, unsubscribed, bounced or complained.
 *
 * One more reader gets it when an account asks (never the form): an active
 * one that no existing account is linked to, inside the same limits. The account of
 * that address has no other way to show the address is theirs, and opening
 * the link is what links the reader to it (linkConfirmedReader in
 * members.ts). The reader stays active whether or not the link is opened.
 *
 * Nothing comes back, and the email is not waited for: the provider call
 * takes seconds, and a slow or failed one would tell the caller that the
 * address was not a reader yet.
 */
export async function openConfirmation(
	email: string,
	origin: ConfirmationOrigin,
	context: { deps: ReaderDeps; now: Date; services: ReaderServices }
): Promise<void> {
	let row = await pendingRowFor(email, origin, context.now);
	const asked = origin.source === "account" && row?.status === "active";
	if (row?.userId && asked) {
		row = (await freeOfGoneAccount(row)) ?? row;
	}
	const again = asked && !row?.userId;
	if (!(row && (row.status === "pending" || again))) {
		return;
	}
	// A provider failure (down, quota, key) frees the place again, so the
	// reader can ask once more; nothing about the error is passed on. The log
	// gets its kind only, as its text can hold the address.
	const sending = requestConfirmation(row, context.services, context.now, {
		again,
	}).catch((error: unknown) => {
		logConfirmationFailure(error);
		return false;
	});
	context.deps.later?.(sending);
}

/**
 * Subscribes an address to the weekly digest (openConfirmation). The answer
 * is the same whatever the list knows about the address.
 */
export async function subscribeReader(
	input: { email: unknown; source?: unknown },
	deps: ReaderDeps = {}
): Promise<ReaderResult<{ ok: true }>> {
	const email =
		typeof input.email === "string" ? normalizeAddress(input.email) : "";
	if (!isValidAddress(email)) {
		return refuse("bad_address");
	}
	const services = readerServices(deps);
	if (!services) {
		return refuse("unavailable");
	}
	const now = deps.now ?? new Date();
	const sourceDetail =
		typeof input.source === "string" && SOURCE_DETAIL_RE.test(input.source)
			? input.source
			: undefined;
	await openConfirmation(
		email,
		{ source: "site", sourceDetail },
		{ deps, now, services }
	);
	return done({ ok: true });
}

/** Confirms the address of a pending reader. Confirming twice is fine. */
export async function confirmReader(
	token: unknown,
	deps: ReaderDeps = {}
): Promise<ReaderResult<{ email: string }>> {
	const claims = claimsOf(token, "confirm", deps);
	if (!claims.ok) {
		return claims;
	}
	const now = deps.now ?? new Date();
	const row = await findReader(claims.value.id);
	if (!row) {
		return refuse("invalid");
	}
	if (row.status === "pending") {
		const confirmed = await NewsletterSubscriber.updateOne(
			{ _id: row._id, status: "pending" },
			{
				$set: { status: "active", confirmedAt: now },
				$unset: { unsubscribedAt: "", unsubscribedIssueId: "" },
			}
		);
		if (confirmed.modifiedCount) {
			// The owner said yes with a link mailed to the address: a no the
			// mailbox got under another spelling is taken back with it.
			await reopenMailbox(row.email);
		}
		const after = await findReader(row._id);
		return after?.status === "active"
			? done({ email: maskAddress(after.email) })
			: refuse("invalid");
	}
	// An unsubscribed, bounced or complained reader is not brought back by
	// an old confirmation link: only a new subscribe sends a new one.
	return row.status === "active"
		? done({ email: maskAddress(row.email) })
		: refuse("invalid");
}

/**
 * The active reader a confirmation link was mailed to; null for a link that
 * is not valid (any more) and for a reader who is not active. Reads only.
 */
export async function confirmedReader(
	token: unknown,
	deps: ReaderDeps = {}
): Promise<ReaderRow | null> {
	const claims = claimsOf(token, "confirm", deps);
	if (!claims.ok) {
		return null;
	}
	const row = await findReader(claims.value.id);
	return row?.status === "active" ? row : null;
}

/**
 * Whether the For You edition is offered to a reader: its switch is on, and
 * the reader has an account whose saves and picks it is made from.
 */
function offersForYou(row: ReaderRow, deps: ReaderDeps): boolean {
	return Boolean(row.userId) && forYouEnabled(deps.env);
}

/** The cadences of the reader a manage link was sent to. */
export async function readerPreferences(
	token: unknown,
	deps: ReaderDeps = {}
): Promise<ReaderResult<SubscriberPreferences>> {
	const claims = claimsOf(token, "manage", deps);
	if (!claims.ok) {
		return claims;
	}
	const row = await findReader(claims.value.id);
	if (!row) {
		return refuse("invalid");
	}
	const dailyAvailable = await accountIncludesDaily(
		row.userId,
		deps.now ?? new Date()
	);
	return done(preferencesOf(row, dailyAvailable, offersForYou(row, deps)));
}

/**
 * Counts an unsubscribe on the email it came from, once per email. The
 * delivery must belong to the reader: the token signs both together, and
 * the row is checked again here.
 */
async function countUnsubscribeOn(
	deliveryId: string | null,
	subscriberId: unknown,
	now: Date
): Promise<void> {
	if (!deliveryId) {
		return;
	}
	const delivery = await NewsletterDelivery.findOneAndUpdate(
		{
			_id: deliveryId,
			subscriberId,
			unsubscribedAt: { $exists: false },
		},
		{ $set: { unsubscribedAt: now } }
	)
		.select("issueId")
		.lean<{ issueId: unknown } | null>();
	if (!delivery) {
		return;
	}
	await Promise.all([
		NewsletterIssue.updateOne(
			{ _id: delivery.issueId },
			{ $inc: { "stats.unsubscribed": 1 } }
		),
		NewsletterSubscriber.updateOne(
			{ _id: subscriberId },
			{ $set: { unsubscribedIssueId: delivery.issueId } }
		),
	]);
}

/**
 * Changes the cadences of the reader a manage link was sent to. The link
 * was mailed to the address, so turning a cadence on again re-subscribes an
 * unsubscribed reader at once. The daily digest stays off without a plan
 * that includes it. All off is an unsubscribe.
 */
export async function updateReaderPreferences(
	token: unknown,
	change: CadenceChange,
	deps: ReaderDeps = {}
): Promise<ReaderResult<SubscriberPreferences>> {
	const claims = claimsOf(token, "manage", deps);
	if (!claims.ok) {
		return claims;
	}
	const now = deps.now ?? new Date();
	const row = await findReader(claims.value.id);
	if (!row) {
		return refuse("invalid");
	}
	const dailyAvailable = await accountIncludesDaily(row.userId, now);
	const forYouOffered = offersForYou(row, deps);
	const update = cadenceUpdate(row, change, {
		dailyAvailable,
		forYouOffered,
		mayActivate: true,
		now,
	});
	const changed = await writeCadenceUpdate(row, update, { now });
	if (changed && update.set?.status === "unsubscribed") {
		await countUnsubscribeOn(claims.value.deliveryId, row._id, now);
	}
	const after = await findReader(row._id);
	return after
		? done(preferencesOf(after, dailyAvailable, forYouOffered))
		: refuse("invalid");
}

/** What the unsubscribe page shows before the reader presses the button. */
export async function unsubscribeStatus(
	token: unknown,
	deps: ReaderDeps = {}
): Promise<ReaderResult<{ email: string | null; unsubscribed: boolean }>> {
	const claims = claimsOf(token, "manage", deps);
	if (!claims.ok) {
		return claims;
	}
	const row = await findReader(claims.value.id);
	if (!row) {
		// Nothing is stored for this link any more, so nothing will be sent.
		return done({ email: null, unsubscribed: true });
	}
	return done({
		email: maskAddress(row.email),
		unsubscribed: row.status === "unsubscribed" || isFinal(row.status),
	});
}

/**
 * Unsubscribes the reader a manage link was sent to, from every cadence, at
 * once. Used by the unsubscribe page and by the one-click POST of mail
 * programs. A bounced or complained reader stays as they are (they get
 * nothing already). A reader who never confirmed says no with this, for
 * the address and for its mailbox (leaveList).
 */
export async function unsubscribeReader(
	token: unknown,
	deps: ReaderDeps = {}
): Promise<ReaderResult<{ unsubscribed: true }>> {
	const claims = claimsOf(token, "manage", deps);
	if (!claims.ok) {
		return claims;
	}
	const now = deps.now ?? new Date();
	if (await leaveList(claims.value.id, now)) {
		await countUnsubscribeOn(claims.value.deliveryId, claims.value.id, now);
	}
	return done({ unsubscribed: true });
}
