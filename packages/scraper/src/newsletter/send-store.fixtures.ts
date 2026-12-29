/**
 * Fixtures of the send tests: an in-memory send store with the same rules
 * as the database one (conditional moves, one row per reader, claims), a
 * provider that keeps one email per idempotency key like useSend does, a
 * clock the tests move by hand, and a sample issue.
 */
import {
	EMPTY_ISSUE_STATS,
	type IssueContent,
	type IssueStatus,
	type NewsletterKind,
	type SubscriberStatus,
	UNANSWERED_LEFT_OUT_REASON,
} from "@updatenight/types/newsletter";
import { loadNewsletterSettings } from "./config.ts";
import type { NewsletterMessage, NewsletterProvider } from "./provider.ts";
import { CADENCE_FIELDS, dailyIncluded } from "./recipients.ts";
import type {
	ClaimedDelivery,
	ReaderNow,
	RecipientRow,
	ReleaseOutcome,
	SendIssue,
	SendStore,
} from "./send-store.ts";

export const TOKEN_SECRET = "send-loop-test-secret-0123456789abcdefghij";
export const KEYS = { current: TOKEN_SECRET };
export const SETTINGS = loadNewsletterSettings({ NODE_ENV: "test" });
export const NOW = new Date("2026-12-05T02:00:00.000Z");

/** The earlier of two times, as Mongo's $min of a field and a missing one. */
function earlier(a: Date | null | undefined, b: Date | null): Date | null {
	if (!(a && b)) {
		return a ?? b;
	}
	return a.getTime() <= b.getTime() ? a : b;
}

let nextId = 0;
/** A fresh lower-case 24 character id, in creation order. */
export function newId(): string {
	nextId++;
	return nextId.toString(16).padStart(24, "0");
}

export const SAMPLE_CONTENT: IssueContent = {
	subject: "Six tools and seven stories from this week",
	preheader: "A terminal agent, a vector store in one file, and more.",
	intro: "A quiet week for launches and a busy one for agents.",
	tools: [
		{
			entryId: "e1",
			kind: "tool",
			slug: "inkline",
			name: "Inkline",
			tagline: "Write release notes from your commits.",
			blurb: "It reads the merged pull requests and drafts the notes.",
			url: "https://app.updatenight.com/tools/inkline",
		},
	],
	news: [
		{
			newsId: "n1",
			title: "A model that runs on a phone",
			blurb: "It answers in under a second on a recent phone.",
			sourceName: "Example News",
			sourceUrl: "https://news.example.com/story",
			url: "https://app.updatenight.com/news#n1",
			postedAt: "2026-12-03T10:00:00.000Z",
		},
	],
	trending: [],
};

export interface MemoryReader extends ReaderNow {
	id: string;
	/** Unsubscribed by the reader, or a no to a confirmation email. */
	left?: boolean;
}

export interface MemoryDelivery {
	claimedAt: Date | null;
	error?: string;
	id: string;
	issueId: string;
	provider?: string;
	providerId?: string | null;
	sentAt?: Date;
	status: "failed" | "left-out" | "queued" | "sent";
	subscriberId: string;
	to: string;
	/** The first try with no answer, as the database keeps it. */
	triedAt?: Date | null;
}

export interface MemoryPlan {
	currentPeriodEnd?: Date;
	status: "active" | "canceled" | "expired";
	tier: string;
}

export class MemorySendStore implements SendStore {
	readonly issues = new Map<
		string,
		SendIssue & { lockUntil: Date | null; sentAt?: Date }
	>();
	readonly readers: MemoryReader[] = [];
	readonly deliveries: MemoryDelivery[] = [];
	/** Plans by user id. */
	readonly plans = new Map<string, MemoryPlan>();
	/** Called after a row is marked sent, to play the provider's webhook. */
	afterSent: ((issue: SendIssue) => void) | null = null;

	addIssue(
		kind: NewsletterKind = "weekly",
		status: IssueStatus = "draft"
	): SendIssue {
		const issue = {
			id: newId(),
			kind,
			periodKey: "2026-12-05",
			slug: `${kind}-2026-12-05`,
			status,
			content: SAMPLE_CONTENT,
			links: [
				{ url: "https://app.updatenight.com/tools/inkline" },
				{ url: "https://news.example.com/story" },
			],
			stats: { ...EMPTY_ISSUE_STATS },
			haltReason: null,
			lockUntil: null,
		};
		this.issues.set(issue.id, issue);
		return issue;
	}

	addReader(input: {
		daily?: boolean;
		forYou?: boolean;
		status?: SubscriberStatus;
		userId?: string | null;
		weekly?: boolean;
	}): MemoryReader {
		const id = newId();
		const reader: MemoryReader = {
			id,
			email: `reader-${id.slice(-4)}@example.com`,
			status: input.status ?? "active",
			weekly: input.weekly ?? true,
			daily: input.daily ?? false,
			forYou: input.forYou ?? false,
			userId: input.userId ?? null,
		};
		this.readers.push(reader);
		return reader;
	}

	issue(id: string) {
		const found = this.issues.get(id);
		if (!found) {
			throw new Error(`no issue ${id}`);
		}
		return found;
	}

	beginSend(issueId: string, from: IssueStatus) {
		const issue = this.issues.get(issueId);
		if (issue?.status !== from) {
			return Promise.resolve(false);
		}
		issue.status = "sending";
		issue.haltReason = null;
		issue.lockUntil = null;
		return Promise.resolve(true);
	}

	loadIssue(issueId: string) {
		const issue = this.issues.get(issueId);
		return Promise.resolve(
			issue ? { ...issue, stats: { ...issue.stats } } : null
		);
	}

	lockIssue(issueId: string, now: Date, until: Date) {
		const issue = this.issues.get(issueId);
		const free =
			!issue?.lockUntil || issue.lockUntil.getTime() <= now.getTime();
		if (issue?.status !== "sending" || !free) {
			return Promise.resolve(null);
		}
		issue.lockUntil = until;
		return Promise.resolve(until);
	}

	renewIssue(issueId: string, held: Date, until: Date) {
		const issue = this.issues.get(issueId);
		if (
			issue?.status !== "sending" ||
			issue.lockUntil?.getTime() !== held.getTime()
		) {
			return Promise.resolve(null);
		}
		issue.lockUntil = until;
		return Promise.resolve({ status: issue.status, stats: { ...issue.stats } });
	}

	releaseIssue(issueId: string, held: Date) {
		const issue = this.issues.get(issueId);
		if (issue?.lockUntil?.getTime() === held.getTime()) {
			issue.lockUntil = null;
		}
		return Promise.resolve();
	}

	finishIssue(issueId: string, held: Date, now: Date) {
		const issue = this.issues.get(issueId);
		if (
			issue?.status !== "sending" ||
			issue.lockUntil?.getTime() !== held.getTime()
		) {
			return Promise.resolve(false);
		}
		issue.status = "sent";
		issue.sentAt = now;
		issue.lockUntil = null;
		return Promise.resolve(true);
	}

	haltIssue(issueId: string, reason: string) {
		const issue = this.issues.get(issueId);
		if (issue?.status !== "sending") {
			return Promise.resolve(false);
		}
		issue.status = "halted";
		issue.haltReason = reason;
		issue.lockUntil = null;
		return Promise.resolve(true);
	}

	setRecipients(issueId: string, recipients: number) {
		this.issue(issueId).stats.recipients = recipients;
		return Promise.resolve();
	}

	recipientPage(kind: NewsletterKind, afterId: string | null, limit: number) {
		const rows: RecipientRow[] = this.readers
			.filter(
				(reader) =>
					reader.status === "active" &&
					reader[CADENCE_FIELDS[kind]] === true &&
					(kind === "weekly" || reader.userId !== null) &&
					(afterId === null || reader.id > afterId)
			)
			// filter made a new array, so sorting it in place is safe.
			.sort((a, b) => a.id.localeCompare(b.id))
			.slice(0, limit)
			.map((reader) => ({
				id: reader.id,
				email: reader.email,
				userId: reader.userId,
			}));
		return Promise.resolve(rows);
	}

	paidUserIds(userIds: readonly string[], now: Date) {
		const paid = new Set<string>();
		for (const userId of userIds) {
			const plan = this.plans.get(userId);
			const current =
				plan?.status === "active" &&
				(!plan.currentPeriodEnd ||
					plan.currentPeriodEnd.getTime() > now.getTime());
			if (plan && current && dailyIncluded(plan.tier)) {
				paid.add(userId);
			}
		}
		return Promise.resolve(paid);
	}

	readerNow(subscriberId: string) {
		const reader = this.readers.find((row) => row.id === subscriberId);
		return Promise.resolve(reader ? { ...reader } : null);
	}

	queueDeliveries(issueId: string, readers: readonly RecipientRow[]) {
		let added = 0;
		for (const reader of readers) {
			const exists = this.deliveries.some(
				(row) => row.issueId === issueId && row.subscriberId === reader.id
			);
			if (!exists) {
				this.deliveries.push({
					id: newId(),
					issueId,
					subscriberId: reader.id,
					to: reader.email,
					status: "queued",
					claimedAt: null,
				});
				added++;
			}
		}
		return Promise.resolve(added);
	}

	countDeliveries(issueId: string) {
		return Promise.resolve(
			this.deliveries.filter((row) => row.issueId === issueId).length
		);
	}

	claimDelivery(issueId: string, now: Date, staleBefore: Date) {
		const row = this.deliveries.find(
			(candidate) =>
				candidate.issueId === issueId &&
				candidate.status === "queued" &&
				(candidate.claimedAt === null ||
					candidate.claimedAt.getTime() < staleBefore.getTime())
		);
		if (!row) {
			return Promise.resolve(null);
		}
		// A stale claim was a try whose answer never came.
		row.triedAt = earlier(row.triedAt, row.claimedAt);
		row.claimedAt = now;
		const claimed: ClaimedDelivery = {
			id: row.id,
			subscriberId: row.subscriberId,
			to: row.to,
			triedAt: row.triedAt,
		};
		return Promise.resolve(claimed);
	}

	pendingDeliveries(issueId: string) {
		return Promise.resolve(
			this.deliveries.filter(
				(row) => row.issueId === issueId && row.status === "queued"
			).length
		);
	}

	private queued(deliveryId: string): MemoryDelivery | undefined {
		return this.deliveries.find(
			(row) => row.id === deliveryId && row.status === "queued"
		);
	}

	markSent(
		delivery: ClaimedDelivery,
		issueId: string,
		input: { now: Date; provider: string; providerId: string | null }
	) {
		const row = this.queued(delivery.id);
		if (row) {
			row.status = "sent";
			row.claimedAt = null;
			row.provider = input.provider;
			row.providerId = input.providerId;
			row.sentAt = input.now;
			const issue = this.issue(issueId);
			issue.stats.sent++;
			this.afterSent?.(issue);
		}
		return Promise.resolve();
	}

	markFailed(
		delivery: ClaimedDelivery,
		issueId: string,
		input: { error: string; provider: string }
	) {
		const row = this.queued(delivery.id);
		if (row) {
			row.status = "failed";
			row.claimedAt = null;
			row.provider = input.provider;
			row.error = input.error;
			this.issue(issueId).stats.failed++;
		}
		return Promise.resolve();
	}

	releaseDelivery(deliveryId: string, outcome: ReleaseOutcome) {
		const row = this.queued(deliveryId);
		if (row) {
			if (outcome === "unanswered") {
				row.triedAt = earlier(row.triedAt, row.claimedAt);
			}
			row.claimedAt = null;
		}
		return Promise.resolve();
	}

	leaveOutUnanswered(delivery: ClaimedDelivery, issueId: string) {
		const row = this.queued(delivery.id);
		if (row) {
			row.status = "left-out";
			row.claimedAt = null;
			row.error = UNANSWERED_LEFT_OUT_REASON;
			this.issue(issueId).stats.leftOut++;
		}
		return Promise.resolve();
	}

	dropDelivery(deliveryId: string) {
		const index = this.deliveries.findIndex(
			(row) => row.id === deliveryId && row.status === "queued"
		);
		if (index >= 0) {
			this.deliveries.splice(index, 1);
		}
		return Promise.resolve();
	}

	resumableIssueIds(now: Date) {
		return Promise.resolve(
			[...this.issues.values()]
				.filter(
					(issue) =>
						issue.status === "sending" &&
						(!issue.lockUntil || issue.lockUntil.getTime() <= now.getTime())
				)
				.map((issue) => issue.id)
		);
	}

	testReader(email: string) {
		const found = this.readers.find((row) => row.email === email);
		const reader =
			found ?? this.addReader({ status: "unsubscribed", weekly: false });
		reader.email = email;
		return Promise.resolve({
			id: reader.id,
			left: reader.left === true,
			status: reader.status,
		});
	}
}

/**
 * Keeps one email per idempotency key, as useSend does for 24 hours: the
 * same key again answers the first id and delivers nothing. `handovers`
 * counts every request, `delivered` every email a reader would get.
 */
export class KeyedProvider implements NewsletterProvider {
	readonly name = "keyed";
	readonly delivered = new Map<string, NewsletterMessage>();
	handovers = 0;
	/** Errors to throw on the next calls, in order. */
	readonly failures: Error[] = [];

	send(message: NewsletterMessage): Promise<string> {
		this.handovers++;
		const failure = this.failures.shift();
		if (failure) {
			return Promise.reject(failure);
		}
		if (!this.delivered.has(message.idempotencyKey)) {
			this.delivered.set(message.idempotencyKey, message);
		}
		return Promise.resolve(`id-${message.idempotencyKey}`);
	}
}

/** A clock that only moves when the test (or a sleep) moves it. */
export class TestClock {
	private at: number;
	readonly sleeps: number[] = [];

	constructor(start: Date = NOW) {
		this.at = start.getTime();
	}

	now = (): Date => new Date(this.at);

	advance(ms: number): void {
		this.at += ms;
	}

	sleep = (ms: number): Promise<void> => {
		this.sleeps.push(ms);
		this.at += ms;
		return Promise.resolve();
	};
}
