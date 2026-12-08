/**
 * One run of an issue's send. The run takes the issue's lock, so only one
 * run on any server sends an issue at a time, and renews it before each
 * email; an admin's stop or a lost lock ends the run between two emails.
 *
 * The first run of an issue writes a queued delivery row for each reader and
 * freezes their number in stats.recipients. Every run then takes queued rows
 * one by one: it reads the reader again (an unsubscribe since the start
 * wins), hands the email to the provider with the row id as the
 * idempotency key, and writes the answer on the row. A run that dies between
 * the handover and the answer leaves the row queued; the next run sends it
 * with the same key, and the provider does not deliver it twice.
 *
 * A reader with an account and interests gets their own "Picked for you"
 * block (send-picks.ts); everybody else, and a reader whose picks could not
 * be read, gets the issue as it is.
 */
import type { NewsletterTokenKeys } from "@updatenight/db/newsletter-tokens";
import { errorText } from "../error-text.ts";
import type { NewsletterSettings } from "./config.ts";
import { recipientLinks } from "./links.ts";
import {
	type NewsletterMessage,
	type NewsletterProvider,
	ProviderDuplicateError,
	ProviderKeyError,
	ProviderRejectError,
} from "./provider.ts";
import { queueRecipients, stillReceives } from "./recipients.ts";
import { issueMessage } from "./send-message.ts";
import {
	type PicksStore,
	picksLeftOutLine,
	type ReaderEmailParts,
	ReaderPicker,
} from "./send-picks.ts";
import { mongoPicksStore } from "./send-picks-mongo.ts";
import {
	CLAIM_STALE_MS,
	HALT_REASONS,
	healthHaltReason,
	LOCK_TTL_MS,
	MAX_REFUSED_IN_A_ROW,
	MAX_UNAVAILABLE_IN_A_ROW,
	retryDelayMs,
	sendIntervalMs,
} from "./send-rules.ts";
import type { ClaimedDelivery, SendIssue, SendStore } from "./send-store.ts";

export interface SendLoopDeps {
	clock: () => Date;
	keys: NewsletterTokenKeys;
	log: (line: string) => void;
	/**
	 * Where each reader's picks are read and their links stored. Left out,
	 * the database (the server and the newsletter command run connected).
	 */
	picks?: PicksStore;
	provider: NewsletterProvider;
	settings: NewsletterSettings;
	sleep: (ms: number) => Promise<void>;
	store: SendStore;
}

/**
 * "sent": every reader was handled. "halted": the run stopped the issue.
 * "lost": the issue was stopped by somebody else or the lock was taken.
 * "paused": the provider kept failing, or rows of a dead run are not free
 * yet; the next tick goes on. "busy": another run holds the issue.
 * "missing": no issue, or not one that is going out.
 */
export type SendOutcome =
	| "busy"
	| "halted"
	| "lost"
	| "missing"
	| "paused"
	| "sent";

export interface SendRunResult {
	/** Queued readers who left the list (or lost the plan) before their email. */
	dropped: number;
	failed: number;
	outcome: SendOutcome;
	sent: number;
}

type Handover =
	| { kind: "sent"; providerId: string | null }
	| { kind: "failed"; error: string }
	| { kind: "halt"; reason: string }
	| { kind: "retry" };

/** Hands one message over and sorts the answer into what the loop does next. */
async function handOver(
	provider: NewsletterProvider,
	message: NewsletterMessage
): Promise<Handover> {
	try {
		return { kind: "sent", providerId: await provider.send(message) };
	} catch (error) {
		if (error instanceof ProviderDuplicateError) {
			// Handed over by a run that died before it wrote the answer.
			return { kind: "sent", providerId: null };
		}
		if (error instanceof ProviderRejectError) {
			return { kind: "failed", error: errorText(error) };
		}
		if (error instanceof ProviderKeyError) {
			return {
				kind: "halt",
				reason: `${HALT_REASONS.providerKey} (${errorText(error, 200)})`,
			};
		}
		return { kind: "retry" };
	}
}

class SendRun {
	private readonly deps: SendLoopDeps;
	private readonly issue: SendIssue;
	private readonly picker: ReaderPicker;
	private held: Date;
	private lastHandover = Number.NEGATIVE_INFINITY;
	private unavailableInRow = 0;
	private refusedInRow = 0;
	readonly result: SendRunResult = {
		outcome: "sent",
		sent: 0,
		failed: 0,
		dropped: 0,
	};

	constructor(deps: SendLoopDeps, issue: SendIssue, held: Date) {
		this.deps = deps;
		this.issue = issue;
		this.held = held;
		this.picker = new ReaderPicker({
			issue,
			log: deps.log,
			siteUrl: deps.settings.siteUrl,
			store: deps.picks ?? mongoPicksStore,
		});
	}

	private lockUntil(now: Date): Date {
		return new Date(now.getTime() + LOCK_TTL_MS);
	}

	/** Moves the lock on; false when the run must stop (and why is set). */
	private async keepGoing(now: Date): Promise<boolean> {
		const until = this.lockUntil(now);
		const progress = await this.deps.store.renewIssue(
			this.issue.id,
			this.held,
			until
		);
		if (!progress) {
			this.result.outcome = "lost";
			return false;
		}
		this.held = until;
		const health = healthHaltReason(progress.stats);
		if (health) {
			await this.halt(health);
			return false;
		}
		return true;
	}

	private async halt(reason: string): Promise<void> {
		await this.deps.store.haltIssue(this.issue.id, reason);
		this.result.outcome = "halted";
	}

	/** Waits until the rate allows the next handover. */
	private async keepRate(): Promise<void> {
		const interval = sendIntervalMs(this.deps.settings.sendPerSecond);
		const wait = this.lastHandover + interval - this.deps.clock().getTime();
		if (wait > 0) {
			await this.deps.sleep(wait);
		}
		this.lastHandover = this.deps.clock().getTime();
	}

	private message(
		delivery: ClaimedDelivery,
		parts: ReaderEmailParts
	): Promise<NewsletterMessage> {
		const { deps, issue } = this;
		const links = recipientLinks({
			deliveryId: delivery.id,
			subscriberId: delivery.subscriberId,
			issueLinks: parts.links,
			keys: deps.keys,
			settings: deps.settings,
			slug: issue.slug,
		});
		return issueMessage({
			issue: { ...issue, ...(parts.forYou ? { forYou: parts.forYou } : {}) },
			links,
			oneClickUnsubscribeUrl: links.oneClickUnsubscribeUrl,
			settings: deps.settings,
			to: delivery.to,
			idempotencyKey: delivery.id,
		});
	}

	/**
	 * The reader's email, or the general one when the email with their
	 * picks cannot be made (a block that takes it over the size limit).
	 */
	private async readerMessage(
		delivery: ClaimedDelivery,
		parts: ReaderEmailParts
	): Promise<NewsletterMessage> {
		if (!parts.forYou) {
			return await this.message(delivery, parts);
		}
		try {
			return await this.message(delivery, parts);
		} catch (error) {
			this.deps.log(picksLeftOutLine(this.issue.slug, error));
			return await this.message(delivery, this.picker.general());
		}
	}

	/** One queued row; false when the run must stop. */
	private async sendOne(delivery: ClaimedDelivery): Promise<boolean> {
		const { store } = this.deps;
		const now = this.deps.clock();
		const reader = await stillReceives(
			store,
			delivery.subscriberId,
			this.issue.kind,
			now
		);
		if (!reader) {
			await store.dropDelivery(delivery.id);
			this.result.dropped++;
			return true;
		}
		const parts = await this.picker.forReader({
			deliveryId: delivery.id,
			now,
			userId: reader.userId,
		});
		let message: NewsletterMessage;
		try {
			message = await this.readerMessage(delivery, parts);
		} catch (error) {
			// The same template and secret make every reader's email: when
			// one cannot be made, none can.
			await store.releaseDelivery(delivery.id);
			await this.halt(`${HALT_REASONS.render} (${errorText(error, 200)})`);
			return false;
		}
		await this.keepRate();
		const answer = await handOver(this.deps.provider, message);
		const provider = this.deps.provider.name;
		switch (answer.kind) {
			case "sent":
				await store.markSent(delivery, this.issue.id, {
					now: this.deps.clock(),
					provider,
					providerId: answer.providerId,
				});
				this.result.sent++;
				this.unavailableInRow = 0;
				this.refusedInRow = 0;
				return true;
			case "failed":
				this.unavailableInRow = 0;
				this.refusedInRow++;
				if (this.refusedInRow >= MAX_REFUSED_IN_A_ROW) {
					// Not this reader's fault: the row stays queued for when
					// the mail is fixed.
					await store.releaseDelivery(delivery.id);
					await this.halt(`${HALT_REASONS.refusedInRow} (${answer.error})`);
					return false;
				}
				await store.markFailed(delivery, this.issue.id, {
					provider,
					error: answer.error,
				});
				this.result.failed++;
				return true;
			case "halt":
				await store.releaseDelivery(delivery.id);
				await this.halt(answer.reason);
				return false;
			default:
				await store.releaseDelivery(delivery.id);
				this.unavailableInRow++;
				if (this.unavailableInRow >= MAX_UNAVAILABLE_IN_A_ROW) {
					this.result.outcome = "paused";
					return false;
				}
				await this.deps.sleep(retryDelayMs(this.unavailableInRow));
				return true;
		}
	}

	/** Freezes the readers of the issue the first time it is sent. */
	private async queueOnce(): Promise<void> {
		if (this.issue.stats.recipients > 0) {
			return;
		}
		const { store } = this.deps;
		const recipients = await queueRecipients(
			store,
			this.issue,
			this.deps.clock()
		);
		await store.setRecipients(this.issue.id, recipients);
	}

	async run(): Promise<void> {
		const { store } = this.deps;
		await this.queueOnce();
		for (;;) {
			const now = this.deps.clock();
			if (!(await this.keepGoing(now))) {
				return;
			}
			const delivery = await store.claimDelivery(
				this.issue.id,
				now,
				new Date(now.getTime() - CLAIM_STALE_MS)
			);
			if (!delivery) {
				break;
			}
			if (!(await this.sendOne(delivery))) {
				return;
			}
		}
		// Rows a dead run claimed a moment ago are not free yet: a later run
		// sends them once their claim is old.
		if ((await store.pendingDeliveries(this.issue.id)) > 0) {
			this.result.outcome = "paused";
			return;
		}
		const finished = await store.finishIssue(
			this.issue.id,
			this.held,
			this.deps.clock()
		);
		this.result.outcome = finished ? "sent" : "lost";
	}

	/** Lets the lock go unless the issue's state already ended it. */
	async release(): Promise<void> {
		const { outcome } = this.result;
		if (outcome === "paused" || outcome === "sent") {
			await this.deps.store.releaseIssue(this.issue.id, this.held);
		}
	}
}

function summary(issue: SendIssue, result: SendRunResult): string {
	return `newsletter ${issue.slug}: ${result.outcome}, sent ${result.sent}, failed ${result.failed}, left out ${result.dropped}`;
}

/** Runs the send of one issue until it is done, stopped or paused. */
export async function runIssueSend(
	issueId: string,
	deps: SendLoopDeps
): Promise<SendRunResult> {
	const issue = await deps.store.loadIssue(issueId);
	if (issue?.status !== "sending") {
		return { outcome: "missing", sent: 0, failed: 0, dropped: 0 };
	}
	const now = deps.clock();
	const held = await deps.store.lockIssue(
		issueId,
		now,
		new Date(now.getTime() + LOCK_TTL_MS)
	);
	if (!held) {
		return { outcome: "busy", sent: 0, failed: 0, dropped: 0 };
	}
	const run = new SendRun(deps, issue, held);
	try {
		await run.run();
	} catch (error) {
		// A database error mid-run: the lock is let go and the next tick
		// goes on from the rows as they are.
		run.result.outcome = "paused";
		deps.log(`newsletter ${issue.slug}: run stopped, ${errorText(error, 300)}`);
	} finally {
		await run.release();
	}
	deps.log(summary(issue, run.result));
	return run.result;
}
