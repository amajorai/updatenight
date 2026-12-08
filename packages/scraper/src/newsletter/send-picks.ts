/**
 * The "Picked for you" part of each reader's email in a send. A reader
 * with an account and something to pick by (topics, kinds or saves) gets
 * the few picks of the issue that suit them; anybody else gets the issue
 * as it is. The picks only ever come from the issue's own content, so a
 * reader never gets an item the issue does not hold.
 *
 * Profiles are read a batch at a time, for the reader at hand and the next
 * queued readers, so a large list does not wait on one read per email.
 * A read is kept under the reader's account id and given out once, to the
 * email of that account; nothing of one reader can reach another's email.
 *
 * The links of a reader's picks are added to the issue's stored links
 * before their email is made, so every link of their email is tracked.
 * A failure anywhere in this part sends that reader the general issue.
 */
import type { InterestProfile } from "@updatenight/db/for-you/weights";
import type {
	IssueContent,
	IssueLink,
	NewsletterKind,
} from "@updatenight/types/newsletter";
import { errorText } from "../error-text.ts";
import {
	FOR_YOU_PICKS,
	type ForYouCandidates,
	pickForReader,
} from "./for-you.ts";
import { collectIssueLinks } from "./issue.ts";
import { hasPicks, withinIssue } from "./reader-picks.ts";
import type { ReaderPicks } from "./template-props.ts";

/** Profiles read in one batch: the reader at hand and the next ones in line. */
export const PROFILE_BATCH = 20;

/** A link of a reader's email as the issue stores it, before any click. */
export type NewIssueLink = Pick<IssueLink, "label" | "section" | "url">;

/** What the picks part reads and writes. send-picks-mongo.ts is the database. */
export interface PicksStore {
	/** The rows behind the issue's picks, read once per run. */
	candidates(content: IssueContent): Promise<ForYouCandidates>;
	/** One account's profile, or null when there is nothing to pick by. */
	profile(userId: string, now: Date): Promise<InterestProfile | null>;
	/**
	 * Adds each link whose url the issue does not store yet, at the end of
	 * its list, and answers the stored list as it is now. Two runs adding
	 * the same url store it once.
	 */
	storeLinks(
		issueId: string,
		links: readonly NewIssueLink[]
	): Promise<{ url: string }[]>;
	/**
	 * The account ids of the queued readers of the issue from this delivery
	 * on, in the order the loop takes them, at most `limit` rows looked at.
	 */
	upcomingAccounts(
		issueId: string,
		fromDeliveryId: string,
		limit: number
	): Promise<string[]>;
}

/** The log line of a reader who gets the general issue because of a failure. */
export function picksLeftOutLine(slug: string, error: unknown): string {
	return `newsletter ${slug}: picks of one reader left out, ${errorText(error, 200)}`;
}

/** The issue as the picks part reads it. */
export interface PicksIssue {
	content: IssueContent;
	id: string;
	kind: NewsletterKind;
	links: readonly { url: string }[];
	slug: string;
}

/** What one reader's email is made with. */
export interface ReaderEmailParts {
	/** The reader's own picks; absent for the general issue. */
	forYou?: ReaderPicks;
	/** The stored links of the issue, in the order of the tracking indexes. */
	links: readonly { url: string }[];
}

type ProfileRead =
	| { ok: true; profile: InterestProfile | null }
	| { ok: false; error: unknown };

/** Turns a read into a value, so a failed read in a batch is never unhandled. */
async function settle(
	read: Promise<InterestProfile | null>
): Promise<ProfileRead> {
	try {
		return { ok: true, profile: await read };
	} catch (error) {
		return { ok: false, error };
	}
}

/**
 * Profile reads of one run, by account id. Each read is given out once;
 * reads of readers the loop did not reach (dropped, or sent by another
 * run) are thrown away when the next batch starts.
 */
export class ProfileBatch {
	private readonly reads = new Map<string, Promise<ProfileRead>>();
	private readonly issueId: string;
	private readonly size: number;
	private readonly store: PicksStore;

	constructor(store: PicksStore, issueId: string, size = PROFILE_BATCH) {
		this.store = store;
		this.issueId = issueId;
		this.size = size;
	}

	/** Profile reads that wait to be given out. */
	get waiting(): number {
		return this.reads.size;
	}

	/** The profile of the account of this delivery's reader; throws when its read failed. */
	async take(
		userId: string,
		deliveryId: string,
		now: Date
	): Promise<InterestProfile | null> {
		if (!this.reads.has(userId)) {
			await this.fill(userId, deliveryId, now);
		}
		const read =
			this.reads.get(userId) ?? settle(this.store.profile(userId, now));
		this.reads.delete(userId);
		const result = await read;
		if (!result.ok) {
			throw result.error;
		}
		return result.profile;
	}

	private async fill(
		userId: string,
		deliveryId: string,
		now: Date
	): Promise<void> {
		this.reads.clear();
		let ids = [userId];
		try {
			const upcoming = await this.store.upcomingAccounts(
				this.issueId,
				deliveryId,
				this.size
			);
			ids = [...new Set([userId, ...upcoming])].slice(0, this.size);
		} catch {
			// Without the list of who comes next, read this reader alone.
		}
		for (const id of ids) {
			this.reads.set(id, settle(this.store.profile(id, now)));
		}
	}
}

export interface ReaderPickerDeps {
	issue: PicksIssue;
	log: (line: string) => void;
	siteUrl: string;
	store: PicksStore;
}

/** The picks part of one run of an issue's send. */
export class ReaderPicker {
	private readonly deps: ReaderPickerDeps;
	private readonly profiles: ProfileBatch;
	private candidates: Promise<ForYouCandidates> | null = null;
	/**
	 * The issue's stored links as last read. The list only grows at its end,
	 * so an older copy still gives every url it holds its right index.
	 */
	private links: readonly { url: string }[];

	constructor(deps: ReaderPickerDeps, batchSize = PROFILE_BATCH) {
		this.deps = deps;
		this.links = deps.issue.links;
		this.profiles = new ProfileBatch(deps.store, deps.issue.id, batchSize);
	}

	/** The general email: no block, the issue's links. */
	general(): ReaderEmailParts {
		return { links: this.links };
	}

	/** What the email of one reader is made with. */
	async forReader(reader: {
		deliveryId: string;
		now: Date;
		userId: string | null;
	}): Promise<ReaderEmailParts> {
		if (!reader.userId) {
			return this.general();
		}
		try {
			const profile = await this.profiles.take(
				reader.userId,
				reader.deliveryId,
				reader.now
			);
			if (!profile) {
				return this.general();
			}
			const { issue } = this.deps;
			const picks = withinIssue(
				pickForReader(
					await this.readCandidates(),
					profile,
					FOR_YOU_PICKS[issue.kind]
				),
				issue.content
			);
			if (!hasPicks(picks)) {
				return this.general();
			}
			return { forYou: picks, links: await this.linksWith(picks) };
		} catch (error) {
			this.deps.log(picksLeftOutLine(this.deps.issue.slug, error));
			return this.general();
		}
	}

	/** The candidates of the issue, read once; a failed read is tried again for the next reader. */
	private readCandidates(): Promise<ForYouCandidates> {
		if (!this.candidates) {
			const read = this.deps.store.candidates(this.deps.issue.content);
			this.candidates = read;
			read.catch(() => {
				if (this.candidates === read) {
					this.candidates = null;
				}
			});
		}
		return this.candidates;
	}

	/** The stored links once every link of the reader's email is among them. */
	private async linksWith(
		picks: ReaderPicks
	): Promise<readonly { url: string }[]> {
		const { issue, siteUrl } = this.deps;
		const known = new Set(this.links.map((link) => link.url));
		const missing = collectIssueLinks(issue.content, siteUrl, {
			kind: issue.kind,
			slug: issue.slug,
			forYou: picks,
		}).filter((link) => !known.has(link.url));
		if (missing.length > 0) {
			this.links = await this.deps.store.storeLinks(issue.id, missing);
		}
		return this.links;
	}
}
