/**
 * The candidates of one issue, read from the database: new tools of the
 * window (filled up with the most viewed when the window is quiet), the
 * stories posted in it, the trending repositories that qualified in it and
 * the newsletter sponsor. Each read is a thin query; the ranking lives in
 * select-score.ts and the row mapping in select-rows.ts.
 */
import {
	Entry,
	News,
	NewsletterIssue,
	Save,
	Sponsorship,
	TrendingCandidate,
	View,
} from "@updatenight/db";
import { CATALOG_ENTRY_KINDS } from "@updatenight/types/entry";
import type { NewsletterKind } from "@updatenight/types/newsletter";
import { ISSUE_SIZES, type NewsletterSettings } from "./config.ts";
import type { IssuePeriod } from "./schedule.ts";
import {
	type EntryRow,
	issueSponsor,
	type NewsRow,
	newsCandidate,
	type SponsorshipRow,
	type TrendingRow,
	toolCandidate,
	trendingPick,
} from "./select-rows.ts";
import {
	byScore,
	type IssueCandidates,
	kindCap,
	type NewsCandidate,
	pickWithVariety,
	rankNews,
	rankTrending,
	type ToolCandidate,
} from "./select-score.ts";

/** Single components are part of a library, never a pick of their own. */
export const ISSUE_ENTRY_KINDS = CATALOG_ENTRY_KINDS.filter(
	(kind) => kind !== "component"
);

/** A pick of one of this many recent issues is not picked again. */
export const REPEAT_LOOKBACK = 8;

/** The issue offers the writer about twice what it holds. */
export const CANDIDATE_FACTOR = 2;

/** Issues readers got: their picks count as seen. */
const SEEN_STATUSES = ["sending", "sent", "halted"];

const ENTRY_FIELDS =
	"kind slug name tagline description ogImage screenshots pricing featured source homepageUrl repoUrl github.stars categories publishedAt";
const NEWS_FIELDS =
	"title summary sourceUrl sourceName postedAt image whyItMatters category relatedEntries";

/** A stored id as the driver returns it; only its text form is used here. */
interface ObjectIdLike {
	toString(): string;
}

interface TimeWindow {
	end: Date;
	start: Date;
}

function windowOf(period: IssuePeriod): TimeWindow {
	return { start: period.windowStart, end: period.windowEnd };
}

/** The tools and stories of the last issues of a kind that readers got. */
export async function recentPicks(
	kind: NewsletterKind,
	periodKey: string
): Promise<{ entryIds: Set<string>; newsIds: Set<string> }> {
	const issues = await NewsletterIssue.find({
		kind,
		periodKey: { $ne: periodKey },
		status: { $in: SEEN_STATUSES },
	})
		.sort({ scheduledAt: -1 })
		.limit(REPEAT_LOOKBACK)
		.select("content.tools.entryId content.news.newsId")
		.lean<
			{
				content?: {
					news?: { newsId: string }[];
					tools?: { entryId: string }[];
				};
			}[]
		>();
	const entryIds = new Set<string>();
	const newsIds = new Set<string>();
	for (const issue of issues) {
		for (const tool of issue.content?.tools ?? []) {
			entryIds.add(tool.entryId);
		}
		for (const story of issue.content?.news ?? []) {
			newsIds.add(story.newsId);
		}
	}
	return { entryIds, newsIds };
}

/**
 * Unique views per entry inside the window: one per signed-in reader, else
 * per address hash, else per row. Most viewed first.
 */
export async function windowViews(
	window: TimeWindow,
	options: { entryIds?: ObjectIdLike[]; limit?: number } = {}
): Promise<Map<string, number>> {
	const match: Record<string, unknown> = {
		createdAt: { $gte: window.start, $lt: window.end },
	};
	if (options.entryIds) {
		match.entryId = { $in: options.entryIds };
	}
	const rows = await View.aggregate<{ _id: ObjectIdLike; views: number }>([
		{ $match: match },
		{
			$group: {
				_id: {
					entry: "$entryId",
					who: {
						$ifNull: ["$userId", { $ifNull: ["$ipHash", "$_id"] }],
					},
				},
			},
		},
		{ $group: { _id: "$_id.entry", views: { $sum: 1 } } },
		{ $sort: { views: -1, _id: 1 } },
		...(options.limit ? [{ $limit: options.limit }] : []),
	]);
	return new Map(rows.map((row) => [row._id.toString(), row.views]));
}

/** Saves per entry made inside the window. */
export async function windowSaves(
	window: TimeWindow,
	entryIds: ObjectIdLike[]
): Promise<Map<string, number>> {
	const rows = await Save.aggregate<{ _id: ObjectIdLike; saves: number }>([
		{
			$match: {
				entryId: { $in: entryIds },
				createdAt: { $gte: window.start, $lt: window.end },
			},
		},
		{ $group: { _id: "$entryId", saves: { $sum: 1 } } },
	]);
	return new Map(rows.map((row) => [row._id.toString(), row.saves]));
}

type LeanEntry = EntryRow & { _id: ObjectIdLike };

async function entryActivity(
	window: TimeWindow,
	rows: LeanEntry[]
): Promise<{ saves: Map<string, number>; views: Map<string, number> }> {
	const ids = rows.map((row) => row._id);
	const [views, saves] = await Promise.all([
		windowViews(window, { entryIds: ids }),
		windowSaves(window, ids),
	]);
	return { views, saves };
}

function toCandidates(
	rows: LeanEntry[],
	activity: { saves: Map<string, number>; views: Map<string, number> },
	fresh: boolean,
	siteUrl: string
): ToolCandidate[] {
	const found: ToolCandidate[] = [];
	for (const row of rows) {
		const id = row._id.toString();
		const candidate = toolCandidate(
			row,
			{
				fresh,
				views: activity.views.get(id) ?? 0,
				saves: activity.saves.get(id) ?? 0,
			},
			siteUrl
		);
		if (candidate) {
			found.push(candidate);
		}
	}
	return found;
}

/**
 * The tools of the window, best first. New entries come first; when there
 * are too few, the most viewed entries of the window fill up the list
 * whatever their publish date.
 */
export async function selectTools(
	period: IssuePeriod,
	siteUrl: string,
	seen: Set<string>
): Promise<{ newByKind: Record<string, number>; tools: ToolCandidate[] }> {
	const window = windowOf(period);
	const wanted = ISSUE_SIZES[period.kind].tools * CANDIDATE_FACTOR;
	const published = await Entry.find({
		status: "published",
		kind: { $in: ISSUE_ENTRY_KINDS },
		publishedAt: { $gte: window.start, $lt: window.end },
	})
		.select(ENTRY_FIELDS)
		.lean<LeanEntry[]>();
	const newByKind: Record<string, number> = {};
	for (const row of published) {
		newByKind[row.kind] = (newByKind[row.kind] ?? 0) + 1;
	}
	const unseen = published.filter((row) => !seen.has(row._id.toString()));
	const fresh = byScore(
		toCandidates(unseen, await entryActivity(window, unseen), true, siteUrl)
	);
	const fill =
		fresh.length < wanted
			? await mostViewed(window, siteUrl, {
					exclude: new Set([...seen, ...fresh.map((tool) => tool.entryId)]),
					count: wanted - fresh.length,
				})
			: [];
	const ordered = [...fresh, ...fill];
	const cap = period.kind === "weekly" ? kindCap(wanted) : wanted;
	return { newByKind, tools: pickWithVariety(ordered, wanted, cap) };
}

/** The most viewed published entries of the window, for a quiet window. */
async function mostViewed(
	window: TimeWindow,
	siteUrl: string,
	options: { count: number; exclude: Set<string> }
): Promise<ToolCandidate[]> {
	const views = await windowViews(window, {
		limit: options.count + options.exclude.size,
	});
	const ids = [...views.keys()].filter((id) => !options.exclude.has(id));
	if (ids.length === 0) {
		return [];
	}
	const rows = await Entry.find({
		_id: { $in: ids },
		status: "published",
		kind: { $in: ISSUE_ENTRY_KINDS },
	})
		.select(ENTRY_FIELDS)
		.lean<LeanEntry[]>();
	const saves = await windowSaves(
		window,
		rows.map((row) => row._id)
	);
	return toCandidates(rows, { views, saves }, false, siteUrl)
		.sort((a, b) => b.views - a.views || b.score - a.score)
		.slice(0, options.count);
}

/** The stories posted inside the window, ranked and without repeats. */
export async function selectNews(
	period: IssuePeriod,
	siteUrl: string,
	seen: Set<string>
): Promise<{ news: NewsCandidate[]; total: number }> {
	const window = windowOf(period);
	const rows = await News.find({
		status: "published",
		postedAt: { $gte: window.start, $lt: window.end },
	})
		.select(NEWS_FIELDS)
		.lean<NewsRow[]>();
	const candidates: NewsCandidate[] = [];
	for (const row of rows) {
		if (seen.has(row._id.toString())) {
			continue;
		}
		const candidate = newsCandidate(row, siteUrl);
		if (candidate) {
			candidates.push(candidate);
		}
	}
	const wanted = ISSUE_SIZES[period.kind].news * CANDIDATE_FACTOR;
	return { news: rankNews(candidates).slice(0, wanted), total: rows.length };
}

/** Trending repositories that qualified inside the window. */
export async function selectTrending(
	period: IssuePeriod,
	tools: readonly ToolCandidate[]
): Promise<IssueCandidates["trending"]> {
	const window = windowOf(period);
	const rows = await TrendingCandidate.find({
		state: "qualified",
		qualifiedAt: { $gte: window.start, $lt: window.end },
	})
		.select("name description url signal videosFound")
		.lean<TrendingRow[]>();
	const picks = rows
		.map(trendingPick)
		.filter((row): row is NonNullable<typeof row> => row !== null);
	const wanted = ISSUE_SIZES[period.kind].trending * CANDIDATE_FACTOR;
	return rankTrending(picks, tools).slice(0, wanted);
}

/**
 * The newsletter sponsor at the time the issue goes out: an active
 * sponsorship of the "newsletter" slot that has started and not ended (as
 * sponsored-entries.ts reads "active"). The longest running one wins.
 */
export async function selectSponsor(
	at: Date
): Promise<IssueCandidates["sponsor"]> {
	const rows = await Sponsorship.find({
		slot: "newsletter",
		status: "active",
		endsAt: { $gt: at },
		$or: [{ startsAt: null }, { startsAt: { $lte: at } }],
	})
		.sort({ startsAt: 1, createdAt: 1 })
		.limit(5)
		.select("companyName adCopy ctaUrl websiteUrl")
		.lean<SponsorshipRow[]>();
	for (const row of rows) {
		const sponsor = issueSponsor(row);
		if (sponsor) {
			return sponsor;
		}
	}
	return;
}

/** Everything one issue of a period may hold, ranked best first. */
export async function selectCandidates(
	period: IssuePeriod,
	settings: Pick<NewsletterSettings, "siteUrl">,
	now: Date
): Promise<IssueCandidates> {
	const seen = await recentPicks(period.kind, period.periodKey);
	const [{ tools, newByKind }, { news, total }] = await Promise.all([
		selectTools(period, settings.siteUrl, seen.entryIds),
		selectNews(period, settings.siteUrl, seen.newsIds),
	]);
	const sendAt =
		period.scheduledAt.getTime() > now.getTime() ? period.scheduledAt : now;
	const [trending, sponsor] = await Promise.all([
		selectTrending(period, tools),
		selectSponsor(sendAt),
	]);
	return {
		tools,
		news,
		trending,
		...(sponsor ? { sponsor } : {}),
		counts: { newByKind, news: total },
	};
}
