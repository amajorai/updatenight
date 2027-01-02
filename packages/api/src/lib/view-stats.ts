import { entryPagePath } from "@updatenight/types/entry-path";
import type { PipelineStage } from "mongoose";

// The view stats of the admin Stats page: opens of entry pages (View) and
// of post and story pages (ContentView), per kind and per day. Both
// collections keep 90 days, so 90 is the widest range.

export const STATS_RANGES = [7, 30, 90] as const;
export type StatsRange = (typeof STATS_RANGES)[number];
export const STATS_KINDS = ["entry", "post", "news"] as const;
export type StatsKind = (typeof STATS_KINDS)[number];
// Days of the stats are days in Singapore, where the team works.
export const STATS_TIME_ZONE = "Asia/Singapore";
const ZONE_OFFSET_MS = 8 * 3_600_000;
const DAY_MS = 86_400_000;
const TOP_LIMIT = 10;
// More than the list shows, for the rows whose page is gone since.
const TOP_FETCH = 25;

export interface KindTotals {
	uniqueViewers: number;
	views: number;
}
export interface StatsDay {
	date: string;
	entry: number;
	news: number;
	post: number;
	uniqueViewers: number;
	views: number;
}
export interface StatsTopItem {
	allTimeViews: number;
	id: string;
	path: string;
	title: string;
	uniqueViewers: number;
	views: number;
}
export interface ViewStats {
	daily: StatsDay[];
	days: StatsRange;
	from: string;
	timeZone: string;
	to: string;
	top: Record<StatsKind, StatsTopItem[]>;
	totals: KindTotals & { byKind: Record<StatsKind, KindTotals> };
}

/** The first moment of the range and its days, oldest first. */
export function statsWindow(days: number, now = Date.now()) {
	const today = Math.floor((now + ZONE_OFFSET_MS) / DAY_MS);
	const first = today - (days - 1);
	const dates = Array.from({ length: days }, (_, index) =>
		new Date((first + index) * DAY_MS).toISOString().slice(0, 10)
	);
	return { dates, from: new Date(first * DAY_MS - ZONE_OFFSET_MS) };
}

/** The day of a time in Singapore, as YYYY-MM-DD. */
export function statsDayOf(time: number): string {
	return new Date(time + ZONE_OFFSET_MS).toISOString().slice(0, 10);
}

// Who viewed: the hashed identity of the view. Old views without one count
// by their account, or each on its own.
const VIEWER = {
	$ifNull: [
		"$ipHash",
		{ $ifNull: [{ $toString: "$userId" }, { $toString: "$_id" }] },
	],
};
const DAY = {
	$dateToString: {
		date: "$createdAt",
		format: "%Y-%m-%d",
		timezone: STATS_TIME_ZONE,
	},
};
const row = (kind: unknown) => ({
	$project: { _id: 0, day: DAY, kind, targetId: 1, viewer: VIEWER },
});

type Stage = Record<string, unknown>;

// The stages are built as plain objects; mongoose's stage types do not take
// a $unionWith pipeline built from the same helpers.
const pipeline = (stages: Stage[]) => stages as unknown as PipelineStage[];

/**
 * Which pages' views count: the ids of the entries, posts and stories of one
 * owner, for their own stats. Null counts every page (the admin page).
 */
export type ViewScope = Partial<Record<StatsKind, unknown[]>> | null;

async function viewsSince(
	from: Date,
	kind: StatsKind | null,
	tail: Stage[],
	scope: ViewScope = null
) {
	const { ContentView, View } = await import("@updatenight/db");
	const since = { createdAt: { $gte: from } };
	const entryRows: Stage[] = [
		{
			$match: scope ? { ...since, entryId: { $in: scope.entry ?? [] } } : since,
		},
		{ $addFields: { targetId: "$entryId" } },
		row({ $literal: "entry" }),
	];
	const contentRows = (kinds: string[]): Stage[] => [
		{
			$match: scope
				? {
						...since,
						$or: kinds.map((name) => ({
							kind: name,
							targetId: { $in: scope[name as StatsKind] ?? [] },
						})),
					}
				: { ...since, kind: { $in: kinds } },
		},
		row("$kind"),
	];
	if (kind === "entry") {
		return View.aggregate(pipeline([...entryRows, ...tail])).allowDiskUse(true);
	}
	if (kind) {
		return ContentView.aggregate(
			pipeline([...contentRows([kind]), ...tail])
		).allowDiskUse(true);
	}
	return View.aggregate(
		pipeline([
			...entryRows,
			{
				$unionWith: {
					coll: ContentView.collection.name,
					pipeline: contentRows(["post", "news"]),
				},
			},
			...tail,
		])
	).allowDiskUse(true);
}

const distinct = (by: Record<string, string>): Stage[] => [
	{ $group: { _id: { ...by, viewer: "$viewer" } } },
	{
		$group: {
			_id: Object.fromEntries(
				Object.keys(by).map((key) => [key, `$_id.${key}`])
			),
			count: { $sum: 1 },
		},
	},
];

interface TopRow {
	_id: unknown;
	uniqueViewers: number;
	views: number;
}

async function topRows(from: Date, kind: StatsKind, scope: ViewScope) {
	return (await viewsSince(
		from,
		kind,
		[
			{
				$group: {
					_id: { targetId: "$targetId", viewer: "$viewer" },
					views: { $sum: 1 },
				},
			},
			{
				$group: {
					_id: "$_id.targetId",
					uniqueViewers: { $sum: 1 },
					views: { $sum: "$views" },
				},
			},
			{ $sort: { views: -1, uniqueViewers: -1, _id: 1 } },
			{ $limit: TOP_FETCH },
		],
		scope
	)) as TopRow[];
}

type Doc = Record<string, unknown> & { _id: unknown; viewCount?: number };

/**
 * A post's title: that of its article, the start of its words, else whose
 * post it is. The body of an article's post is the title and then the text.
 */
export const titleOfPost = (doc: {
	article?: unknown;
	authorName?: unknown;
	body?: unknown;
}) => {
	const article = doc.article as { title?: string } | null | undefined;
	const text = String(article?.title || doc.body || "")
		.replace(/\s+/g, " ")
		.trim();
	if (!text) {
		return `Post by ${doc.authorName ?? "someone"}`;
	}
	return text.length > 90 ? `${text.slice(0, 87).trimEnd()}...` : text;
};

// The title, page and all-time count of each viewed thing that still has a
// page; the rest are left out.
async function pagesOf(kind: StatsKind, ids: unknown[]) {
	const { CommunityPost, Entry, News } = await import("@updatenight/db");
	const filter = { _id: { $in: ids } };
	let docs: Doc[];
	if (kind === "entry") {
		docs = (await Entry.find(filter)
			.select("kind slug name componentSlug componentLibrarySlug viewCount")
			.lean()) as Doc[];
	} else if (kind === "post") {
		docs = (await CommunityPost.find({ ...filter, deletedAt: null })
			.select("article.title body authorName viewCount")
			.lean()) as Doc[];
	} else {
		docs = (await News.find(filter).select("title viewCount").lean()) as Doc[];
	}
	const found = new Map<string, { path: string; title: string; all: number }>();
	for (const doc of docs) {
		const id = String(doc._id);
		const all = Number(doc.viewCount ?? 0);
		if (kind === "entry") {
			const path = entryPagePath(
				doc as unknown as Parameters<typeof entryPagePath>[0]
			);
			if (path) {
				found.set(id, { all, path, title: String(doc.name ?? doc.slug) });
			}
		} else if (kind === "post") {
			found.set(id, {
				all,
				path: `/posts/${id}`,
				title: titleOfPost({
					article: doc.article,
					authorName: doc.authorName,
					body: doc.body,
				}),
			});
		} else {
			found.set(id, { all, path: `/news/${id}`, title: String(doc.title) });
		}
	}
	return found;
}

async function topOf(
	from: Date,
	kind: StatsKind,
	scope: ViewScope = null
): Promise<StatsTopItem[]> {
	const rows = await topRows(from, kind, scope);
	const found = await pagesOf(
		kind,
		rows.map((item) => item._id)
	);
	const items: StatsTopItem[] = [];
	for (const item of rows) {
		const id = String(item._id);
		const page = found.get(id);
		if (page && items.length < TOP_LIMIT) {
			items.push({
				allTimeViews: page.all,
				id,
				path: page.path,
				title: page.title,
				uniqueViewers: item.uniqueViewers,
				views: item.views,
			});
		}
	}
	return items;
}

interface CountRow {
	_id: { day?: string; kind?: StatsKind };
	count: number;
}

/**
 * The first day (YYYY-MM-DD in Singapore) with a view of the scope's pages
 * in the last 90 days, or null when there is none.
 */
export async function firstViewDay(
	scope: ViewScope,
	now = Date.now()
): Promise<string | null> {
	const { from } = statsWindow(STATS_RANGES.at(-1) ?? 90, now);
	const rows = (await viewsSince(
		from,
		null,
		[{ $group: { _id: null, day: { $min: "$day" } } }],
		scope
	)) as { day?: string }[];
	return rows[0]?.day ?? null;
}

/**
 * The numbers of the admin Stats page for the last `days` days; with a
 * scope, the same numbers for one owner's pages alone.
 */
export async function viewStats(
	days: StatsRange,
	now = Date.now(),
	scope: ViewScope = null
): Promise<ViewStats> {
	const { dates, from } = statsWindow(days, now);
	const counts = (tail: Stage[]) =>
		viewsSince(from, null, tail, scope) as Promise<CountRow[]>;
	const [perDayKind, uniquePerDay, uniquePerKind, uniqueAll, tops] =
		await Promise.all([
			counts([
				{
					$group: {
						_id: { day: "$day", kind: "$kind" },
						count: { $sum: 1 },
					},
				},
			]),
			counts(distinct({ day: "$day" })),
			counts(distinct({ kind: "$kind" })),
			counts([{ $group: { _id: "$viewer" } }, { $count: "count" }]),
			Promise.all(STATS_KINDS.map((kind) => topOf(from, kind, scope))),
		]);

	const daily = new Map<string, StatsDay>(
		dates.map((date) => [
			date,
			{ date, entry: 0, news: 0, post: 0, uniqueViewers: 0, views: 0 },
		])
	);
	const byKind = Object.fromEntries(
		STATS_KINDS.map((kind) => [kind, { uniqueViewers: 0, views: 0 }])
	) as Record<StatsKind, KindTotals>;
	for (const { _id, count } of perDayKind) {
		const day = _id.day ? daily.get(_id.day) : undefined;
		if (day && _id.kind && _id.kind in byKind) {
			day[_id.kind] += count;
			day.views += count;
			byKind[_id.kind].views += count;
		}
	}
	for (const { _id, count } of uniquePerDay) {
		const day = _id.day ? daily.get(_id.day) : undefined;
		if (day) {
			day.uniqueViewers = count;
		}
	}
	for (const { _id, count } of uniquePerKind) {
		if (_id.kind && _id.kind in byKind) {
			byKind[_id.kind].uniqueViewers = count;
		}
	}
	const series = [...daily.values()];
	return {
		daily: series,
		days,
		from: from.toISOString(),
		timeZone: STATS_TIME_ZONE,
		to: new Date(now).toISOString(),
		top: Object.fromEntries(
			STATS_KINDS.map((kind, index) => [kind, tops[index] ?? []])
		) as Record<StatsKind, StatsTopItem[]>,
		totals: {
			byKind,
			uniqueViewers: uniqueAll[0]?.count ?? 0,
			views: series.reduce((sum, day) => sum + day.views, 0),
		},
	};
}
