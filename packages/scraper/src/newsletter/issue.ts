/**
 * Makes the issue of a period: picks, words and links, stored as a draft
 * (or as skipped when the period held too little). One issue per kind and
 * day; an issue that exists is left alone, except a draft or a skipped one
 * that is asked to be made again.
 */
import { DAILY_DIGEST_SOLD } from "@updatenight/config/newsletter";
import { NewsletterIssue } from "@updatenight/db";
import type {
	IssueContent,
	IssueLink,
	IssueStatus,
	IssueWriter,
	NewsletterKind,
} from "@updatenight/types/newsletter";
import {
	ISSUE_SIZES,
	MIN_ISSUE_PICKS,
	type NewsletterSettings,
} from "./config.ts";
import {
	type WriteIssueInput,
	type WrittenIssue,
	writeIssue,
} from "./editor.ts";
import { issuePageUrl } from "./links.ts";
import type { IssuePeriod } from "./schedule.ts";
import { selectCandidates } from "./select.ts";
import type { IssueCandidates } from "./select-score.ts";
import { safeUrl } from "./select-urls.ts";
import { digestProps } from "./template-props.ts";

export interface BuildIssueInput {
	now: Date;
	period: IssuePeriod;
	/** Rebuild the content of an existing draft of the period in place. */
	replaceDraft?: boolean;
	/** Look again at a period that was skipped, in place. */
	replaceSkipped?: boolean;
	settings: NewsletterSettings;
}

export interface BuildIssueResult {
	issueId: string;
	/** "made": a draft was written. "exists": the period already has an issue and it was left alone. "empty": too few picks, stored as a skipped issue. */
	status: "made" | "exists" | "empty";
}

/** What a new or rebuilt issue stores. */
export interface IssueDoc {
	content: IssueContent;
	kind: NewsletterKind;
	links: IssueLink[];
	periodKey: string;
	scheduledAt: Date;
	slug: string;
	status: Extract<IssueStatus, "draft" | "skipped">;
	windowEnd: Date;
	windowStart: Date;
	writer: IssueWriter;
	writerModel: string | null;
}

/** The reads and writes of buildIssue, so its rules are tested in memory. */
export interface IssueStore {
	/** Stores a new issue and answers its id; throws the duplicate key error. */
	create(doc: IssueDoc): Promise<string>;
	find(
		kind: NewsletterKind,
		periodKey: string
	): Promise<{ id: string; status: IssueStatus } | null>;
	/** Writes over an issue that still has status `from`; false when not. */
	replace(id: string, from: IssueStatus, doc: IssueDoc): Promise<boolean>;
}

export interface BuildIssueDeps {
	select: (
		period: IssuePeriod,
		settings: NewsletterSettings,
		now: Date
	) => Promise<IssueCandidates>;
	store: IssueStore;
	write: (input: WriteIssueInput) => Promise<WrittenIssue>;
}

const DUPLICATE_KEY = 11_000;

export function isDuplicateKeyError(error: unknown): boolean {
	return (
		typeof error === "object" &&
		error !== null &&
		"code" in error &&
		error.code === DUPLICATE_KEY
	);
}

export const mongoIssueStore: IssueStore = {
	async find(kind, periodKey) {
		const found = await NewsletterIssue.findOne({ kind, periodKey })
			.select("_id status")
			.lean<{ _id: { toString(): string }; status: IssueStatus } | null>();
		return found ? { id: found._id.toString(), status: found.status } : null;
	},
	async create(doc) {
		const { writerModel, ...rest } = doc;
		const created = await NewsletterIssue.create({
			...rest,
			...(writerModel ? { writerModel } : {}),
		});
		return String(created._id);
	},
	async replace(id, from, doc) {
		const {
			writerModel,
			kind: _kind,
			periodKey: _key,
			slug: _slug,
			...rest
		} = doc;
		const result = await NewsletterIssue.updateOne(
			{ _id: id, status: from },
			{
				$set: { ...rest, ...(writerModel ? { writerModel } : {}) },
				// Words made again by the writer are no longer an admin's edit.
				// The banner shows the old ones, so the tick makes another.
				$unset: {
					banner: 1,
					editedBy: 1,
					...(writerModel ? {} : { writerModel: 1 }),
				},
			}
		);
		return result.matchedCount > 0;
	},
};

export const defaultBuildDeps: BuildIssueDeps = {
	select: selectCandidates,
	store: mongoIssueStore,
	write: (input) => writeIssue(input),
};

/** Picks an issue holds. */
export function pickCount(content: IssueContent): number {
	return content.tools.length + content.news.length + content.trending.length;
}

/** The most picks the candidates can fill, before any words are written. */
function possiblePicks(
	candidates: IssueCandidates,
	kind: NewsletterKind
): number {
	const size = ISSUE_SIZES[kind];
	return (
		Math.min(candidates.tools.length, size.tools) +
		Math.min(candidates.news.length, size.news) +
		Math.min(candidates.trending.length, size.trending)
	);
}

export interface CollectLinkOptions {
	kind: NewsletterKind;
	/** "weekly-2026-12-05", for the browser link of the issue. */
	slug: string;
}

/**
 * Every address the email links to, each once, in the order the template
 * uses them. The kind decides the order (the weekly leads with its top
 * story) and the upgrade link, and the slug makes the browser link, so
 * both are needed besides the content.
 */
export function collectIssueLinks(
	content: IssueContent,
	siteUrl: string,
	options: CollectLinkOptions
): Pick<IssueLink, "label" | "section" | "url">[] {
	const found: Pick<IssueLink, "label" | "section" | "url">[] = [];
	const seen = new Set<string>();
	const periodKey = options.slug.slice(options.kind.length + 1);
	digestProps(
		{
			content,
			kind: options.kind,
			periodKey,
		},
		{
			siteUrl,
			webViewUrl: issuePageUrl(siteUrl, options.slug),
			// The daily offer of the weekly, only while a plan sells the daily.
			upgradeUrl: DAILY_DIGEST_SOLD ? `${siteUrl}/pricing` : "",
			preferencesUrl: "",
			unsubscribeUrl: "",
			openPixelUrl: null,
		},
		(url, label, section) => {
			const safe = safeUrl(url);
			if (!safe) {
				return null;
			}
			if (!seen.has(safe)) {
				seen.add(safe);
				found.push({ url: safe, label, section });
			}
			return safe;
		}
	);
	return found;
}

async function writeFor(
	input: BuildIssueInput,
	candidates: IssueCandidates,
	deps: BuildIssueDeps
): Promise<WrittenIssue> {
	const { period, settings } = input;
	// A period with too little is stored as skipped; the model is not asked
	// to write words nobody gets.
	const enough =
		possiblePicks(candidates, period.kind) >= MIN_ISSUE_PICKS[period.kind];
	return await deps.write({
		candidates,
		kind: period.kind,
		periodKey: period.periodKey,
		settings: { writer: enough ? settings.writer : "rules" },
	});
}

/** Whether the caller asked to write over an issue with this status. */
function mayReplace(input: BuildIssueInput, status: IssueStatus): boolean {
	return (
		(input.replaceDraft === true && status === "draft") ||
		(input.replaceSkipped === true && status === "skipped")
	);
}

/** Makes (or when asked makes again) the issue of a period. */
export async function buildIssue(
	input: BuildIssueInput,
	deps: BuildIssueDeps = defaultBuildDeps
): Promise<BuildIssueResult> {
	const { period, settings } = input;
	const existing = await deps.store.find(period.kind, period.periodKey);
	if (existing && !mayReplace(input, existing.status)) {
		return { issueId: existing.id, status: "exists" };
	}
	const candidates = await deps.select(period, settings, input.now);
	const written = await writeFor(input, candidates, deps);
	const empty = pickCount(written.content) < MIN_ISSUE_PICKS[period.kind];
	const links = collectIssueLinks(written.content, settings.siteUrl, {
		kind: period.kind,
		slug: period.slug,
	}).map((link) => ({ ...link, clicks: 0, uniqueClicks: 0 }));
	const doc: IssueDoc = {
		kind: period.kind,
		periodKey: period.periodKey,
		slug: period.slug,
		windowStart: period.windowStart,
		windowEnd: period.windowEnd,
		scheduledAt: period.scheduledAt,
		status: empty ? "skipped" : "draft",
		writer: written.writer,
		writerModel: written.writerModel,
		content: written.content,
		links,
	};
	const status = empty ? "empty" : "made";
	if (existing) {
		const replaced = await deps.store.replace(
			existing.id,
			existing.status,
			doc
		);
		return { issueId: existing.id, status: replaced ? status : "exists" };
	}
	try {
		return { issueId: await deps.store.create(doc), status };
	} catch (error) {
		if (!isDuplicateKeyError(error)) {
			throw error;
		}
		// Another run made the issue between the read and the write.
		const made = await deps.store.find(period.kind, period.periodKey);
		if (!made) {
			throw error;
		}
		return { issueId: made.id, status: "exists" };
	}
}
