/**
 * The newsletter settings of a member signed in to the site. The reader row
 * is linked to the account by its id. A row with the account's address is
 * only taken over (linked and changed) when the account's address is
 * verified: anybody can make an account with somebody else's address, and
 * that must never be enough to read or change that address's subscription.
 *
 * A member whose verified address is the row's address is active at once.
 *
 * An account whose address is not verified is treated as the form of the
 * site is: the owner of the address gets the confirmation email, the row
 * stays unlinked, and the answer is one fixed body. Sign-up needs no
 * verified address, so any other answer would tell whoever asks whether
 * an address they do not own is a reader. Such a member gets the weekly
 * digest after confirming, not the daily one.
 *
 * The confirmation link is the proof such an account can give: it is mailed
 * to the address only, so the signed-in member who opens it reads that
 * mailbox. The reader is then linked to the account, if the address of the
 * account as it is stored is the reader's and the reader has no account yet
 * (linkConfirmedReader). The account's address stays not verified: that is
 * for the sign-in to decide, not for the newsletter. A reader of that
 * address who is active already gets the confirmation email again when the
 * member asks, so there is a link to open.
 */
import { NewsletterSubscriber, User } from "@updatenight/db";
import { isDuplicateKeyError } from "@updatenight/db/duplicate-key";
import { isObjectId } from "@updatenight/db/object-id";
import type {
	MemberNewsletter,
	MemberNewsletterSaved,
} from "@updatenight/types/newsletter";
import { isValidAddress, normalizeAddress } from "./addresses.ts";
import {
	logConfirmationFailure,
	requestConfirmation,
} from "./confirmation-requests.ts";
import { forYouEnabled } from "./for-you-switch.ts";
import { freeOfGoneAccount } from "./gone-accounts.ts";
import { reopenMailbox } from "./mailbox-limits.ts";
import {
	accountIncludesDaily,
	type CadenceChange,
	cadenceUpdate,
	preferencesOf,
	READER_FIELDS,
	type ReaderRow,
} from "./reader-state.ts";
import { writeCadenceUpdate } from "./reader-writes.ts";
import {
	confirmedReader,
	openConfirmation,
	type ReaderDeps,
	type ReaderResult,
	readerServices,
} from "./readers.ts";

interface Account {
	email: string;
	id: string;
	verified: boolean;
}

/** The answer of a request that changed nothing this account may see. */
const UNCHANGED: MemberNewsletterSaved = {
	confirmationSent: false,
	preferences: null,
};
/**
 * The one answer of an account without a verified address that turned the
 * weekly digest on, whatever the list knows about the address.
 */
const OWNER_ASKED: MemberNewsletterSaved = {
	confirmationSent: true,
	preferences: null,
};

/** The account as it is stored now; the session copy may be old. */
async function accountOf(userId: string): Promise<Account | null> {
	if (!isObjectId(userId)) {
		return null;
	}
	const user = await User.findById(userId)
		.select("email emailVerified")
		.lean<{ email?: string; emailVerified?: boolean } | null>();
	if (!user?.email) {
		return null;
	}
	return {
		id: userId,
		email: normalizeAddress(user.email),
		verified: user.emailVerified === true,
	};
}

interface MemberRow {
	/** True when the row is linked to this account. */
	linked: boolean;
	row: ReaderRow;
}

/**
 * The row of a member: the one linked to the account, else the unlinked
 * one with the account's address. A row linked to another account is
 * never the member's, unless that account is gone: the verified owner of
 * the address then finds it unlinked.
 */
async function memberRow(account: Account): Promise<MemberRow | null> {
	const linked = await NewsletterSubscriber.findOne({ userId: account.id })
		.select(READER_FIELDS)
		.lean<ReaderRow | null>();
	if (linked) {
		return { linked: true, row: linked };
	}
	const byAddress = await NewsletterSubscriber.findOne({ email: account.email })
		.select(READER_FIELDS)
		.lean<ReaderRow | null>();
	if (!byAddress) {
		return null;
	}
	if (!byAddress.userId) {
		return { linked: false, row: byAddress };
	}
	const freed = account.verified && (await freeOfGoneAccount(byAddress));
	return freed ? { linked: false, row: freed } : null;
}

/** The answer for a write that lost to another reader of the account. */
function takenOrThrow(error: unknown): "taken" {
	if (isDuplicateKeyError(error)) {
		return "taken";
	}
	throw error;
}

/** Fills the empty account field of a row, unless the account has a reader. */
async function linkRow(
	filter: Record<string, unknown>,
	userId: string
): Promise<void> {
	await NewsletterSubscriber.updateOne(
		// Linking only ever fills an empty account field.
		{ ...filter, userId: { $exists: false } },
		{ $set: { userId } }
	).catch(takenOrThrow);
}

/**
 * Links the unlinked row of a verified member's address to the account, the
 * first time the member is shown it. A reader who joined signed out, or
 * before accounts were linked, is then the member's row from here on, also
 * after the address of the account changes. Only an empty account field is
 * ever filled, so a row another request linked meanwhile stays as it is.
 * The database holds one reader per account: when another reader was linked
 * to the account at the same moment, this one stays unlinked (linkRow).
 */
async function linkOwnRow(account: Account, found: MemberRow): Promise<void> {
	const own = account.verified && found.row.email === account.email;
	if (found.linked || !own) {
		return;
	}
	await linkRow({ _id: found.row._id, email: account.email }, account.id);
}

/**
 * The member's subscription for GET /me. Changes nothing but the link of
 * the row of a verified member's address to the account (linkOwnRow).
 */
export async function memberNewsletter(
	userId: string,
	deps: ReaderDeps = {}
): Promise<MemberNewsletter | null> {
	const account = await accountOf(userId);
	if (!account) {
		return null;
	}
	const now = deps.now ?? new Date();
	const dailyAvailable = await accountIncludesDaily(account.id, now);
	const found = await memberRow(account);
	// An unlinked row is shown only to the verified owner of its address.
	const visible = found && (found.linked || account.verified);
	if (found && visible) {
		await linkOwnRow(account, found);
	}
	return {
		dailyAvailable,
		preferences: visible
			? preferencesOf(found.row, dailyAvailable, forYouEnabled(deps.env))
			: null,
	};
}

/**
 * Links the reader a confirmation link was mailed to with the account of
 * the signed-in member who opened it (POST /confirm with a session). Only
 * when all of this holds, else nothing changes:
 * - the link is valid and its reader is active (confirmReader ran first),
 * - the address of the account, as stored now, is the reader's address,
 * - the reader is linked to no account that still exists, and the account
 *   to no reader.
 *
 * A link opened in the session of another account links nothing, and a
 * reader that has an account keeps it. Nothing comes back: the answer of
 * the confirm request must not say whether a reader was linked.
 */
export async function linkConfirmedReader(
	token: unknown,
	userId: string,
	deps: ReaderDeps = {}
): Promise<void> {
	const row = await confirmedReader(token, deps);
	if (!row) {
		return;
	}
	const account = await accountOf(userId);
	if (!account || row.email !== account.email) {
		return;
	}
	if (await NewsletterSubscriber.exists({ userId: account.id })) {
		return;
	}
	if (row.userId && !(await freeOfGoneAccount(row))) {
		return;
	}
	await linkRow(
		{ _id: row._id, email: account.email, status: "active" },
		account.id
	);
}

/** Whether a confirmation must go out for a row after a change. */
async function confirmIfPending(
	rowId: unknown,
	deps: ReaderDeps,
	now: Date
): Promise<boolean> {
	const row = await NewsletterSubscriber.findById(rowId)
		.select(READER_FIELDS)
		.lean<ReaderRow | null>();
	if (row?.status !== "pending") {
		return false;
	}
	const services = readerServices(deps);
	if (!services) {
		return false;
	}
	try {
		return await requestConfirmation(row, services, now);
	} catch (error) {
		// Not sent, and the slot was freed: the answer says so with
		// confirmationSent false, and the member can ask again.
		logConfirmationFailure(error);
		return false;
	}
}

interface ChangeContext {
	dailyAvailable: boolean;
	deps: ReaderDeps;
	now: Date;
}

/** The answer for the member's own row; the row is linked to the account. */
function answerOf(row: ReaderRow, context: ChangeContext) {
	return preferencesOf(
		row,
		context.dailyAvailable,
		forYouEnabled(context.deps.env)
	);
}

async function changeOwnRow(
	account: Account,
	found: MemberRow,
	change: CadenceChange,
	context: ChangeContext
): Promise<MemberNewsletterSaved> {
	const { row } = found;
	const owner = account.verified && row.email === account.email;
	const update = cadenceUpdate(row, change, {
		dailyAvailable: context.dailyAvailable,
		forYouOffered: forYouEnabled(context.deps.env),
		mayActivate: owner,
		now: context.now,
	});
	await writeCadenceUpdate(row, update, {
		// Linking only ever fills an empty account field.
		filter: found.linked ? {} : { userId: { $exists: false } },
		now: context.now,
		set: { userId: account.id },
	});
	const confirmationSent = await confirmIfPending(
		row._id,
		context.deps,
		context.now
	);
	const after = await NewsletterSubscriber.findById(row._id)
		.select(READER_FIELDS)
		.lean<ReaderRow | null>();
	const visible = after && String(after.userId ?? "") === account.id;
	return {
		confirmationSent,
		preferences: visible ? answerOf(after, context) : null,
	};
}

/**
 * The request of an account whose address is not verified. Turning the
 * weekly digest on asks the owner of the address, as the form does
 * (openConfirmation); the email is not waited for, and opening its link
 * signed in links the reader to this account. Everything else changes
 * nothing: there is no row this account may turn off, and the daily digest
 * needs the verified account of the address. Both answers are fixed, and
 * "unavailable" comes before the list is read, so none of them depends on
 * the address.
 */
async function askAddressOwner(
	account: Account,
	change: CadenceChange,
	deps: ReaderDeps,
	now: Date
): Promise<ReaderResult<MemberNewsletterSaved>> {
	if (!change.weekly) {
		return { ok: true, value: { ...UNCHANGED } };
	}
	const services = readerServices(deps);
	if (!services) {
		return { ok: false, reason: "unavailable" };
	}
	await openConfirmation(
		account.email,
		{ source: "account" },
		{ deps, now, services }
	);
	return { ok: true, value: { ...OWNER_ASKED } };
}

/** The first row of a member whose address is verified: active at once. */
async function createMemberRow(
	account: Account,
	change: CadenceChange,
	context: ChangeContext
): Promise<MemberNewsletterSaved | "taken"> {
	const daily = change.daily && context.dailyAvailable;
	const forYou = change.forYou === true && forYouEnabled(context.deps.env);
	if (!(change.weekly || daily || forYou)) {
		return { ...UNCHANGED };
	}
	try {
		const created = await NewsletterSubscriber.create({
			email: account.email,
			userId: account.id,
			source: "account",
			weekly: change.weekly,
			daily,
			...(forYou ? { forYou } : {}),
			status: "active",
			confirmedAt: context.now,
		});
		// The verified owner said yes: a no the mailbox got under another
		// spelling of the address is taken back with it.
		await reopenMailbox(account.email);
		const row = await NewsletterSubscriber.findById(created._id)
			.select(READER_FIELDS)
			.lean<ReaderRow | null>();
		return {
			confirmationSent: false,
			preferences: row ? answerOf(row, context) : null,
		};
	} catch (error) {
		return takenOrThrow(error);
	}
}

/**
 * Changes the member's cadences (PUT /me). The daily digest needs a plan
 * that includes it: asking for it without one is refused with "plan".
 */
export async function updateMemberNewsletter(
	userId: string,
	change: CadenceChange,
	deps: ReaderDeps = {}
): Promise<ReaderResult<MemberNewsletterSaved>> {
	const account = await accountOf(userId);
	if (!account) {
		return { ok: false, reason: "invalid" };
	}
	if (!isValidAddress(account.email)) {
		return { ok: false, reason: "bad_address" };
	}
	const now = deps.now ?? new Date();
	const dailyAvailable = await accountIncludesDaily(account.id, now);
	if (change.daily && !dailyAvailable) {
		return { ok: false, reason: "plan" };
	}
	const context = { dailyAvailable, deps, now };
	// Two tries: a row made or linked by another request between the read
	// and the write is read again and changed instead.
	for (let attempt = 0; attempt < 2; attempt++) {
		const found = await memberRow(account);
		if (found && (found.linked || account.verified)) {
			const changed = await changeOwnRow(account, found, change, context).catch(
				takenOrThrow
			);
			if (changed !== "taken") {
				return { ok: true, value: changed };
			}
			continue;
		}
		// Only a verified address may take over or make the row of an
		// address. Everybody else asks its owner.
		if (!account.verified) {
			return askAddressOwner(account, change, deps, now);
		}
		// The address is on a row of another account: not this member's.
		if (await NewsletterSubscriber.exists({ email: account.email })) {
			return { ok: true, value: { ...UNCHANGED } };
		}
		const created = await createMemberRow(account, change, context);
		if (created !== "taken") {
			return { ok: true, value: created };
		}
	}
	return { ok: false, reason: "unavailable" };
}
