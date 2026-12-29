/**
 * Reads what a For You issue needs from the database: what each item of the
 * pool is about (once per run) and what a member did (once per email). Reads
 * only, and only the member's own rows. The rules are in for-you-content.ts.
 */
import {
	Entry,
	FeedSignal,
	Follow,
	News,
	Save,
	SelfLibrary,
} from "@updatenight/db";
import { isObjectId } from "@updatenight/db/object-id";
import type { IssueContent } from "@updatenight/types/newsletter";
import {
	itemFeatures,
	personalContent,
	type TasteAction,
	type TasteSignal,
} from "./for-you-content.ts";

/** Makes the issue of one member, or null when too little fits them. */
export type ForYouWriter = (
	userId: string,
	now: Date
) => Promise<IssueContent | null>;

/** The newest rows of a member that are read; older ones hardly count. */
const MAX_SAVES = 100;
const MAX_SIGNALS = 500;
const MAX_FOLLOWS = 200;

interface EntryRow {
	_id: unknown;
	brandId?: unknown;
	categories?: string[];
	tags?: string[];
}

interface NewsRow {
	_id: unknown;
	brandId?: unknown;
	relatedEntries?: unknown[];
	sourceName?: string;
	topics?: string[];
}

interface TargetRef {
	action: TasteAction;
	at: Date;
	/** "entry:<id>" or "news:<id>". */
	target: string;
}

const ENTRY_PREFIX = "entry:";
const NEWS_PREFIX = "news:";

function idsOf(keys: readonly string[], prefix: string): string[] {
	const ids = keys
		.filter((key) => key.startsWith(prefix))
		.map((key) => key.slice(prefix.length));
	return [...new Set(ids)].filter(isObjectId);
}

async function entryRows(ids: readonly string[]): Promise<EntryRow[]> {
	if (ids.length === 0) {
		return [];
	}
	return await Entry.find({ _id: { $in: ids } })
		.select("brandId categories tags")
		.lean<EntryRow[]>();
}

async function newsRows(ids: readonly string[]): Promise<NewsRow[]> {
	if (ids.length === 0) {
		return [];
	}
	return await News.find({ _id: { $in: ids } })
		.select("brandId relatedEntries sourceName topics")
		.lean<NewsRow[]>();
}

/** What each item is about, by its key; an item that is gone is left out. */
async function featuresOf(
	keys: readonly string[]
): Promise<Map<string, string[]>> {
	const [entries, stories] = await Promise.all([
		entryRows(idsOf(keys, ENTRY_PREFIX)),
		newsRows(idsOf(keys, NEWS_PREFIX)),
	]);
	const relatedIds = stories.flatMap((story) =>
		(story.relatedEntries ?? []).map(String)
	);
	const related = new Map(
		(await entryRows([...new Set(relatedIds)].filter(isObjectId))).map(
			(row) => [String(row._id), row]
		)
	);
	const found = new Map<string, string[]>();
	for (const row of entries) {
		found.set(
			`${ENTRY_PREFIX}${String(row._id)}`,
			itemFeatures({
				brand: row.brandId,
				categories: row.categories,
				tags: row.tags,
			})
		);
	}
	for (const story of stories) {
		const tied = (story.relatedEntries ?? []).flatMap((id) => {
			const row = related.get(String(id));
			return row
				? itemFeatures({ brand: row.brandId, categories: row.categories })
				: [];
		});
		// Most outlets have no brand yet, so their name stands in for one.
		const own = itemFeatures({
			brand: story.brandId ?? story.sourceName,
			topics: story.topics,
		});
		found.set(`${NEWS_PREFIX}${String(story._id)}`, [
			...new Set([...own, ...tied]),
		]);
	}
	return found;
}

async function savedRefs(userId: string): Promise<TargetRef[]> {
	if (!isObjectId(userId)) {
		return [];
	}
	const rows = await Save.find({ userId, organizationId: null })
		.sort({ createdAt: -1 })
		.limit(MAX_SAVES)
		.select("entryId createdAt")
		.lean<{ createdAt: Date; entryId: unknown }[]>();
	return rows.map((row) => ({
		action: "save",
		at: row.createdAt,
		target: `${ENTRY_PREFIX}${String(row.entryId)}`,
	}));
}

async function cardRefs(userId: string): Promise<TargetRef[]> {
	const rows = await FeedSignal.find({
		userId,
		targetType: { $in: ["entry", "news"] },
	})
		.sort({ createdAt: -1 })
		.limit(MAX_SIGNALS)
		.select("action targetType targetId createdAt")
		.lean<
			{
				action: Exclude<TasteAction, "follow" | "pick" | "save">;
				createdAt: Date;
				targetId: string;
				targetType: "entry" | "news";
			}[]
		>();
	return rows.map((row) => ({
		action: row.action,
		at: row.createdAt,
		target: `${row.targetType}:${row.targetId}`,
	}));
}

/** The tools a member picked, and the outlets, which are publishers. */
async function pickedRefs(
	userId: string
): Promise<{ brands: TasteSignal[]; refs: TargetRef[] }> {
	const library = await SelfLibrary.findOne({ userId }).select("picks").lean<{
		picks?: { id: string; kind: string; pickedAt: Date }[];
	} | null>();
	const brands: TasteSignal[] = [];
	const refs: TargetRef[] = [];
	for (const pick of library?.picks ?? []) {
		if (pick.kind === "outlet") {
			brands.push({
				action: "pick",
				at: pick.pickedAt,
				features: itemFeatures({ brand: pick.id }),
			});
		} else {
			refs.push({
				action: "pick",
				at: pick.pickedAt,
				target: `${ENTRY_PREFIX}${pick.id}`,
			});
		}
	}
	return { brands, refs };
}

async function followedBrands(userId: string): Promise<TasteSignal[]> {
	const rows = await Follow.find({
		followerId: userId,
		targetKind: "publisher",
	})
		.sort({ createdAt: -1 })
		.limit(MAX_FOLLOWS)
		.select("targetId createdAt")
		.lean<{ createdAt: Date; targetId: string }[]>();
	return rows.map((row) => ({
		action: "follow",
		at: row.createdAt,
		features: itemFeatures({ brand: row.targetId }),
	}));
}

/** Everything a member did that says what they like. */
export async function tasteSignals(userId: string): Promise<TasteSignal[]> {
	const [saved, cards, picked, followed] = await Promise.all([
		savedRefs(userId),
		cardRefs(userId),
		pickedRefs(userId),
		followedBrands(userId),
	]);
	const refs = [...saved, ...cards, ...picked.refs];
	const features = await featuresOf(refs.map((ref) => ref.target));
	return [
		...refs.map((ref) => ({
			...ref,
			features: features.get(ref.target) ?? [],
		})),
		...picked.brands,
		...followed,
	];
}

/** Reads what the pool is about once, then writes one member's issue a call. */
export async function forYouWriter(pool: IssueContent): Promise<ForYouWriter> {
	const features = await featuresOf([
		...pool.tools.map((tool) => `${ENTRY_PREFIX}${tool.entryId}`),
		...pool.news.map((story) => `${NEWS_PREFIX}${story.newsId}`),
	]);
	return async (userId, now) =>
		personalContent(pool, {
			features,
			now,
			signals: await tasteSignals(userId),
		});
}
