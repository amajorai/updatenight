/**
 * Stored newsletter rows as the admin API answers them. Lean rows carry
 * ObjectIds and Dates; the answers carry strings. Pure, so the shapes are
 * tested without a database.
 */
import type {
	AdminIssue,
	AdminSubscriber,
	IssueBanner,
	IssueContent,
	IssueLink,
	IssueStats,
	IssueStatus,
	IssueSummary,
	IssueWriter,
	NewsletterKind,
	SubscriberSource,
	SubscriberStatus,
} from "@updatenight/types/newsletter";
import { EMPTY_ISSUE_STATS } from "@updatenight/types/newsletter";
import { issueBanner } from "./banner-view.ts";
import { csvLine, isoOrNull } from "./stats-math.ts";

/** An issue as `NewsletterIssue.find().lean()` reads it. */
export interface IssueRow {
	_id: unknown;
	banner?: IssueBanner | null;
	content?: Partial<IssueContent> | null;
	haltReason?: string | null;
	kind: NewsletterKind;
	links?: IssueLink[] | null;
	periodKey: string;
	sentAt?: Date | null;
	slug: string;
	stats?: Partial<IssueStats> | null;
	status: IssueStatus;
	writer?: IssueWriter | null;
}

/** A subscriber as `NewsletterSubscriber.find().lean()` reads it. */
export interface SubscriberRow {
	_id: unknown;
	confirmedAt?: Date | null;
	createdAt?: Date | null;
	daily?: boolean | null;
	email: string;
	importedCreatedAt?: Date | null;
	source: SubscriberSource;
	status: SubscriberStatus;
	weekly?: boolean | null;
}

/** Every counter of an issue, zero where the row has none. */
export function issueStats(stats: Partial<IssueStats> | null | undefined) {
	const out: IssueStats = { ...EMPTY_ISSUE_STATS };
	for (const key of Object.keys(EMPTY_ISSUE_STATS) as (keyof IssueStats)[]) {
		const value = stats?.[key];
		if (typeof value === "number" && Number.isFinite(value)) {
			out[key] = value;
		}
	}
	return out;
}

/** The words and picks of an issue, with empty lists where none are stored. */
export function issueContent(
	content: Partial<IssueContent> | null | undefined
): IssueContent {
	const out: IssueContent = {
		subject: content?.subject ?? "",
		preheader: content?.preheader ?? "",
		intro: content?.intro ?? "",
		tools: content?.tools ?? [],
		news: content?.news ?? [],
		trending: content?.trending ?? [],
	};
	if (content?.sponsor) {
		out.sponsor = content.sponsor;
	}
	return out;
}

export function toIssueSummary(row: IssueRow): IssueSummary {
	return {
		id: String(row._id),
		kind: row.kind,
		periodKey: row.periodKey,
		slug: row.slug,
		status: row.status,
		subject: row.content?.subject ?? "",
		preheader: row.content?.preheader ?? "",
		sentAt: isoOrNull(row.sentAt),
		...(row.banner ? { banner: issueBanner(row.banner) } : {}),
	};
}

export function toIssueWithStats(
	row: IssueRow
): IssueSummary & { stats: IssueStats } {
	return { ...toIssueSummary(row), stats: issueStats(row.stats) };
}

export function toAdminIssue(row: IssueRow): AdminIssue {
	return {
		...toIssueSummary(row),
		content: issueContent(row.content),
		haltReason: row.haltReason ?? null,
		links: (row.links ?? []).map((link) => ({
			url: link.url,
			label: link.label,
			section: link.section,
			clicks: link.clicks ?? 0,
			uniqueClicks: link.uniqueClicks ?? 0,
		})),
		stats: issueStats(row.stats),
		writer: row.writer ?? "rules",
	};
}

export function toAdminSubscriber(
	row: SubscriberRow,
	received: number
): AdminSubscriber {
	return {
		id: String(row._id),
		email: row.email,
		status: row.status,
		source: row.source,
		weekly: row.weekly === true,
		daily: row.daily === true,
		confirmedAt: isoOrNull(row.confirmedAt),
		// An imported reader joined the old list long before the import day.
		createdAt:
			isoOrNull(row.importedCreatedAt) ?? isoOrNull(row.createdAt) ?? "",
		received,
	};
}

export const CSV_HEADER = [
	"address",
	"status",
	"weekly",
	"daily",
	"source",
	"confirmed",
	"created",
] as const;

/** The CSV line of one reader, in the order of CSV_HEADER. */
export function subscriberCsvLine(row: SubscriberRow): string {
	return csvLine([
		row.email,
		row.status,
		row.weekly === true,
		row.daily === true,
		row.source,
		isoOrNull(row.confirmedAt),
		isoOrNull(row.importedCreatedAt) ?? isoOrNull(row.createdAt),
	]);
}

/** A stored plan of an account, as `Subscription.find().lean()` reads it. */
export interface PlanRow {
	currentPeriodEnd?: Date | null;
	expiresAt?: Date | null;
	status?: string;
	tier?: string;
	userId: unknown;
}

/**
 * How many daily readers get the daily right now: those whose linked account
 * has a plan that includes it. `tierOf` and `includesDaily` are the shared
 * plan rules, handed in so this stays pure.
 */
export function countPaidDailyReaders(
	readerUserIds: readonly unknown[],
	plans: readonly PlanRow[],
	tierOf: (plan: PlanRow) => string,
	includesDaily: (tier: string) => boolean
): number {
	const paid = new Set<string>();
	for (const plan of plans) {
		if (includesDaily(tierOf(plan))) {
			paid.add(String(plan.userId));
		}
	}
	let count = 0;
	for (const userId of readerUserIds) {
		if (userId !== null && userId !== undefined && paid.has(String(userId))) {
			count++;
		}
	}
	return count;
}
