/**
 * The public archive of the newsletter: issues that were sent, newest
 * first, and one issue by its address. Weekly issues are open to everybody.
 * A daily issue shows its words only to an account whose plan includes the
 * daily digest; everybody else sees the subject, the preheader and that it
 * is locked. Drafts, skipped and halted issues are never public, and
 * neither is a For You issue: every member gets a different one.
 */
import { NewsletterIssue } from "@updatenight/db";
import type {
	IssueBanner,
	IssueContent,
	IssueStatus,
	IssueSummary,
	NewsletterKind,
	PublicIssue,
} from "@updatenight/types/newsletter";
import { ARCHIVE_KINDS, type ArchiveKind } from "@updatenight/types/newsletter";
import { issueBanner } from "./banner-view.ts";
import { accountIncludesDaily } from "./reader-state.ts";

export const MAX_ARCHIVE_PAGE = 50;
// Lower-case words joined by dashes ("weekly-2026-12-05"). Only checked
// for its shape: the issue is then found by exact match.
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_SLUG_LENGTH = 80;
const SUMMARY_FIELDS =
	"kind periodKey slug status sentAt banner content.subject content.preheader";

interface IssueRow {
	_id: unknown;
	banner?: IssueBanner | null;
	content?: Partial<IssueContent> & { preheader?: string; subject?: string };
	kind: NewsletterKind;
	periodKey: string;
	sentAt?: Date | null;
	slug: string;
	status: IssueStatus;
}

function summaryOf(row: IssueRow): IssueSummary {
	return {
		id: String(row._id),
		kind: row.kind,
		periodKey: row.periodKey,
		slug: row.slug,
		status: row.status,
		subject: row.content?.subject ?? "",
		preheader: row.content?.preheader ?? "",
		sentAt: row.sentAt ? row.sentAt.toISOString() : null,
		...(row.banner ? { banner: issueBanner(row.banner) } : {}),
	};
}

export interface ArchiveQuery {
	/** Only issues sent before this time (the next page). */
	before?: Date;
	kind?: ArchiveKind;
	/** 1 to MAX_ARCHIVE_PAGE. */
	limit: number;
}

export interface ArchivePage {
	issues: IssueSummary[];
	/** The `before` of the next page, or null on the last one. */
	nextBefore: string | null;
}

/** One page of sent issues, newest first. */
export async function listPublicIssues(
	query: ArchiveQuery
): Promise<ArchivePage> {
	const limit = Math.min(
		Math.max(Math.trunc(query.limit), 1),
		MAX_ARCHIVE_PAGE
	);
	const filter: Record<string, unknown> = {
		status: "sent",
		kind: query.kind ?? { $in: ARCHIVE_KINDS },
	};
	if (query.before) {
		filter.sentAt = { $lt: query.before };
	}
	// One more than asked, to know whether there is a next page.
	const rows = await NewsletterIssue.find(filter)
		.sort({ sentAt: -1, _id: -1 })
		.limit(limit + 1)
		.select(SUMMARY_FIELDS)
		.lean<IssueRow[]>();
	const page = rows.slice(0, limit).map(summaryOf);
	const last = page.at(-1);
	return {
		issues: page,
		nextBefore: rows.length > limit && last?.sentAt ? last.sentAt : null,
	};
}

/**
 * One sent issue by its address, or null. `userId` is the signed-in
 * account, or null for a visitor.
 */
export async function publicIssue(
	slug: string,
	userId: string | null,
	now: Date = new Date()
): Promise<PublicIssue | null> {
	if (slug.length > MAX_SLUG_LENGTH || !SLUG_RE.test(slug)) {
		return null;
	}
	const row = await NewsletterIssue.findOne({ slug, status: "sent" })
		.select("kind periodKey slug status sentAt banner content")
		.lean<IssueRow | null>();
	if (!row || row.kind === "for-you") {
		return null;
	}
	const summary = summaryOf(row);
	const open =
		row.kind === "weekly" || (await accountIncludesDaily(userId, now));
	return {
		...summary,
		locked: !open,
		content: open ? (row.content as IssueContent) : null,
	};
}
