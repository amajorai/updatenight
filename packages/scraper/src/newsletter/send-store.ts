/**
 * What the send loop reads and writes, as one interface: the issue and its
 * lock, the readers, and the delivery rows. send-store-mongo.ts is the
 * database; the tests use an in-memory one, so every rule of the loop is
 * checked without a database or a provider.
 */
import type {
	IssueBanner,
	IssueContent,
	IssueStats,
	IssueStatus,
	NewsletterKind,
	SubscriberStatus,
} from "@updatenight/types/newsletter";

/** An issue as the send loop needs it. */
export interface SendIssue {
	banner?: IssueBanner;
	content: IssueContent;
	haltReason: string | null;
	id: string;
	kind: NewsletterKind;
	/** The stored links, in the order of the click tracking indexes. */
	links: { url: string }[];
	periodKey: string;
	slug: string;
	stats: IssueStats;
	status: IssueStatus;
}

/** The numbers the loop checks between two emails. */
export interface IssueProgress {
	stats: Pick<IssueStats, "bounced" | "complained" | "sent">;
	status: IssueStatus;
}

/** A reader as the recipient list reads it. */
export interface RecipientRow {
	email: string;
	id: string;
	userId: string | null;
}

/** A reader as stored right now, read again right before their email. */
export interface ReaderNow {
	daily: boolean;
	email: string;
	/** Only true for a reader who turned the For You edition on. */
	forYou?: boolean;
	status: SubscriberStatus;
	userId: string | null;
	weekly: boolean;
}

/**
 * The reader row of an address a test email goes to. `left` is true when
 * the reader said no themselves: an unsubscribe (unsubscribedAt) or a no
 * to a confirmation email (confirmRefusedAt).
 */
export interface TestReader {
	id: string;
	left: boolean;
	status: SubscriberStatus;
}

/** A delivery row the loop took to send. */
export interface ClaimedDelivery {
	id: string;
	subscriberId: string;
	to: string;
	/**
	 * The first try of this row that got no answer, or null: the claim of a
	 * run that died, or a handover the provider did not answer.
	 */
	triedAt: Date | null;
}

/**
 * Why a claimed row is given back. "unanswered": it was handed over and no
 * answer came, so it may have gone out and its try is kept. "not-sent": it
 * did not go out (not made, or refused before delivery).
 */
export type ReleaseOutcome = "not-sent" | "unanswered";

export interface SendStore {
	/**
	 * Takes the issue from `from` (a draft, or a halted issue that may go
	 * on) to "sending". False when the issue is in another state by now.
	 */
	beginSend(issueId: string, from: IssueStatus, now: Date): Promise<boolean>;
	/**
	 * Takes the next queued row whose claim is missing or older than
	 * `staleBefore`. A stale claim counts as a try with no answer (triedAt).
	 */
	claimDelivery(
		issueId: string,
		now: Date,
		staleBefore: Date
	): Promise<ClaimedDelivery | null>;
	countDeliveries(issueId: string): Promise<number>;
	/** Deletes a queued row of a reader who may no longer get the issue. */
	dropDelivery(deliveryId: string): Promise<void>;
	/** "sending" to "sent" for the run that holds the lock. */
	finishIssue(issueId: string, held: Date, now: Date): Promise<boolean>;
	/** "sending" to "halted" with a reason; the lock is let go. */
	haltIssue(issueId: string, reason: string): Promise<boolean>;
	/**
	 * Closes a queued row past its retry window as "left-out" with
	 * UNANSWERED_LEFT_OUT_REASON, and counts it in stats.leftOut, once.
	 */
	leaveOutUnanswered(delivery: ClaimedDelivery, issueId: string): Promise<void>;
	loadIssue(issueId: string): Promise<SendIssue | null>;
	/**
	 * Takes the send lock of a "sending" issue when nobody holds it. The
	 * answer is the lock time to renew with, or null.
	 */
	lockIssue(issueId: string, now: Date, until: Date): Promise<Date | null>;
	markFailed(
		delivery: ClaimedDelivery,
		issueId: string,
		input: { error: string; provider: string }
	): Promise<void>;
	markSent(
		delivery: ClaimedDelivery,
		issueId: string,
		/** providerId is null for an email the provider already had (409). */
		input: { now: Date; provider: string; providerId: string | null }
	): Promise<void>;
	/** Users among these whose plan includes the daily digest at `now`. */
	paidUserIds(userIds: readonly string[], now: Date): Promise<Set<string>>;
	/** Queued rows still to send, claimed or not. */
	pendingDeliveries(issueId: string): Promise<number>;
	/** Adds a queued row per reader; a reader who has one is left alone. */
	queueDeliveries(
		issueId: string,
		readers: readonly RecipientRow[]
	): Promise<number>;
	readerNow(subscriberId: string): Promise<ReaderNow | null>;
	/**
	 * Active readers with the cadence on, in id order after `afterId`. For
	 * the daily and For You kinds only readers linked to an account.
	 */
	recipientPage(
		kind: NewsletterKind,
		afterId: string | null,
		limit: number
	): Promise<RecipientRow[]>;
	/**
	 * Gives a claimed row back for a later try. After an "unanswered" try
	 * the claim time becomes triedAt unless an earlier try set it.
	 */
	releaseDelivery(deliveryId: string, outcome: ReleaseOutcome): Promise<void>;
	releaseIssue(issueId: string, held: Date): Promise<void>;
	/**
	 * Moves the lock on and answers the issue's numbers; null when the lock
	 * was lost or the issue is no longer "sending" (an admin halted it).
	 */
	renewIssue(
		issueId: string,
		held: Date,
		until: Date
	): Promise<IssueProgress | null>;
	/** "sending" issues nobody holds the lock of, oldest first. */
	resumableIssueIds(now: Date): Promise<string[]>;
	setRecipients(issueId: string, recipients: number): Promise<void>;
	/**
	 * The reader row of the address a test email goes to (the admin's own,
	 * or an internal test address), so its unsubscribe links work like a
	 * reader's. An address the list does not have yet is added as one that
	 * gets nothing: unsubscribed, from the admin, with no cadence on, and
	 * without unsubscribedAt (it never left).
	 */
	testReader(email: string): Promise<TestReader>;
}
