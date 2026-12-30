import type { CommunityPost } from "@updatenight/types";
import type { NewsStory } from "@/src/components/news/news-card";
import { apiGet, apiPost } from "@/src/lib/api";
import {
	type DiscoveryEntry,
	entryGithub,
	entryMaker,
	entryOwnLogo,
} from "@/src/lib/catalog-entry";
// Types only: the module itself reads the API on the server.
import type { ApiEntry, ApiList } from "@/src/lib/directory-entries";
import { type ForYouSignal, signalsNow } from "@/src/lib/for-you-signals";
import {
	candidateKey,
	feedbackKey,
	hiddenIds,
	SELF_LIBRARY_API,
	type SelfLibraryPick,
	type SelfLibraryState,
	seedCategories,
} from "@/src/lib/self-library";

/** One row of For you, with why it is there. */
export type ForYouItem =
	| { entry: DiscoveryEntry; kind: "entry"; reason: string }
	| { kind: "news"; reason: string; story: NewsStory }
	| { kind: "post"; post: CommunityPost; reason?: string };

/** The ids of the posts and stories For you shows. */
export interface ForYouShown {
	posts: Set<string>;
	stories: Set<string>;
}

/** What of its rows the feed under For you leaves out: it is there already. */
export function shownIn(items: ForYouItem[]): ForYouShown {
	const shown: ForYouShown = { posts: new Set(), stories: new Set() };
	for (const item of items) {
		if (item.kind === "news") {
			shown.stories.add(item.story._id);
		} else if (item.kind === "post") {
			shown.posts.add(item.post.id);
		}
	}
	return shown;
}

/** An item of GET /api/feed/for-you, before the entry is read into a card. */
type ApiForYouItem =
	| { entry: ApiEntry; kind: "entry"; reason: string }
	| { kind: "news"; reason: string; story: NewsStory }
	| { kind: "post"; post: CommunityPost; reason?: string };

/** An entry of the list API as a card reads it, in the browser. */
export function toEntry(raw: ApiEntry): DiscoveryEntry {
	return {
		_id: String(raw._id),
		brand: entryMaker(raw),
		categories: raw.categories ?? [],
		featured: raw.featured ?? false,
		github: entryGithub(raw),
		kind: raw.kind,
		...(raw.media ? { media: raw.media } : {}),
		name: raw.name,
		ogImage: raw.ogImage,
		logo: entryOwnLogo(raw),
		pricing: raw.pricing,
		...(raw.screenshots ? { screenshots: raw.screenshots } : {}),
		slug: raw.slug,
		sponsored: raw.sponsored ?? false,
		tagline: raw.tagline,
		origin: raw.origin,
	};
}

/** The most starred entries of a category, as GET /api/entries gives them. */
function categoryQuery(category: string): string {
	const params = new URLSearchParams({
		category,
		limit: "12",
		sort: "stars",
		withTotal: "false",
	});
	return `/api/entries?${params.toString()}`;
}

/** Rows For you puts over the feed, at most. */
export const SEEDED_ROWS = 12;

/** Categories of the picks it reads related entries for. */
const SEED_CATEGORIES = 3;

/** Picks it searches the news for by name. */
const NEWS_BY_NAME = 2;

/** Why an entry of a category is there: the pick, or the card, it comes from. */
function categoryReason(state: SelfLibraryState, category: string): string {
	for (const record of Object.values(state.feedback)) {
		if (
			record.action === "more-like-this" &&
			record.target.type === "entry" &&
			record.target.categories?.includes(category)
		) {
			return `More like ${record.target.name}, as you asked`;
		}
	}
	const pick = state.picks.find((item) => item.categories.includes(category));
	return pick ? `Because you love ${pick.name}` : `More in ${category}`;
}

/** e0, e1, n0, e2, e3, n1, ...: two entries, then a story. */
function interleave(entries: ForYouItem[], news: ForYouItem[]): ForYouItem[] {
	const out: ForYouItem[] = [];
	let story = 0;
	entries.forEach((item, at) => {
		out.push(item);
		if (at % 2 === 1 && news[story]) {
			out.push(news[story]);
			story++;
		}
	});
	return [...out, ...news.slice(story)];
}

async function relatedEntries(
	state: SelfLibraryState,
	skip: Set<string>
): Promise<ForYouItem[]> {
	const categories = seedCategories(state).slice(0, SEED_CATEGORIES);
	const lists = await Promise.all(
		categories.map((category) =>
			apiGet<ApiList>(categoryQuery(category))
				.then((list) => ({ category, items: list.items }))
				.catch(() => ({ category, items: [] as ApiEntry[] }))
		)
	);
	const seen = new Set(skip);
	const out: ForYouItem[] = [];
	// The categories take turns, so the first rows are not all one kind.
	const longest = Math.max(0, ...lists.map((list) => list.items.length));
	for (let index = 0; index < longest; index++) {
		for (const list of lists) {
			const raw = list.items[index];
			if (!raw) {
				continue;
			}
			const key = `entry:${String(raw._id)}`;
			if (seen.has(key)) {
				continue;
			}
			seen.add(key);
			out.push({
				entry: toEntry(raw),
				kind: "entry",
				reason: categoryReason(state, list.category),
			});
		}
	}
	return out;
}

async function relatedNews(
	state: SelfLibraryState,
	skip: Set<string>
): Promise<ForYouItem[]> {
	const outlets = new Map(
		state.picks
			.filter((pick) => pick.kind === "outlet")
			.map((pick) => [pick.slug, pick.name])
	);
	const named = state.picks
		.filter((pick) => pick.kind !== "outlet")
		.slice(0, NEWS_BY_NAME);
	const [latest, ...byName] = await Promise.all([
		outlets.size > 0
			? apiGet<{ items: NewsStory[] }>("/api/news?limit=50")
					.then((page) => page.items)
					.catch(() => [] as NewsStory[])
			: Promise.resolve([] as NewsStory[]),
		...named.map((pick) =>
			apiGet<{ items: NewsStory[] }>(
				`/api/news?q=${encodeURIComponent(pick.name)}&limit=3`
			)
				.then((page) => ({ pick, items: page.items }))
				.catch(() => ({ pick, items: [] as NewsStory[] }))
		),
	]);
	const seen = new Set(skip);
	const out: ForYouItem[] = [];
	const add = (story: NewsStory, reason: string) => {
		const key = feedbackKey({ id: story._id, type: "news" });
		if (!seen.has(key)) {
			seen.add(key);
			out.push({ kind: "news", reason, story });
		}
	};
	for (const story of latest as NewsStory[]) {
		const name = story.outlet ? outlets.get(story.outlet.slug) : undefined;
		if (name) {
			add(story, `From ${name}, one of your sources`);
		}
	}
	for (const found of byName as {
		items: NewsStory[];
		pick: SelfLibraryPick;
	}[]) {
		for (const story of found.items) {
			add(story, `About ${found.pick.name}, which you love`);
		}
	}
	return out;
}

/** One page of For you, and how much the API learned it from. */
export interface ForYouPage {
	items: ForYouItem[];
	/** Things the person did that shaped it, picks included. */
	learned: number;
	more: boolean;
}

const OBJECT_ID = /^[a-f\d]{24}$/i;

/** Rows For you shows at most, with every "More for you". */
export const MOST_ROWS = 96;

/** The key of a row, as the API and the card actions name it. */
export function itemKey(item: ForYouItem): string {
	if (item.kind === "entry") {
		return feedbackKey({ id: item.entry._id, type: "entry" });
	}
	if (item.kind === "news") {
		return feedbackKey({ id: item.story._id, type: "news" });
	}
	return feedbackKey({ id: item.post.id, type: "post" });
}

/**
 * The body of POST /api/feed/for-you: what this browser knows of the person.
 * The API adds what the account holds (likes, replies, saves, views).
 */
export function forYouBody(
	state: SelfLibraryState,
	signals: readonly ForYouSignal[],
	exclude: string[],
	limit: number
) {
	return {
		exclude: exclude.slice(0, 400),
		feedback: Object.values(state.feedback)
			.filter((record) => OBJECT_ID.test(record.target.id))
			.slice(-300)
			.map((record) => ({
				action: record.action,
				id: record.target.id,
				type: record.target.type,
			})),
		limit,
		picks: state.picks
			.filter((pick) => OBJECT_ID.test(pick.id))
			.slice(0, 60)
			.map((pick) => ({
				categories: pick.categories.slice(0, 20),
				id: pick.id,
				kind: pick.kind,
				name: pick.name.slice(0, 120),
			})),
		signals: signals.slice(-300),
	};
}

/** A page of For you from the API, which learns from everything above. */
export async function loadPage(
	state: SelfLibraryState,
	exclude: string[],
	limit: number
): Promise<ForYouPage> {
	const answer = await apiPost<{
		items: ApiForYouItem[];
		learned?: number;
		more?: boolean;
	}>(SELF_LIBRARY_API.forYou, forYouBody(state, signalsNow(), exclude, limit));
	if (!Array.isArray(answer.items)) {
		throw new Error("No rows");
	}
	return {
		items: answer.items.map((item) =>
			item.kind === "entry" ? { ...item, entry: toEntry(item.entry) } : item
		),
		learned: answer.learned ?? 0,
		more: answer.more ?? false,
	};
}

/**
 * For you as the API ranks it, else built here from the picks: entries
 * from the categories of the picks (and of "more like this"), the stories
 * of the picked sources and the news about the picked tools.
 */
export async function loadForYou(state: SelfLibraryState): Promise<ForYouPage> {
	try {
		const page = await loadPage(state, [], SEEDED_ROWS);
		if (page.items.length > 0) {
			return page;
		}
	} catch {
		// The API is away: build it from the lists there are.
	}
	const skip = new Set([...hiddenIds(state), ...state.picks.map(candidateKey)]);
	const [entries, news] = await Promise.all([
		relatedEntries(state, skip),
		relatedNews(state, skip),
	]);
	return {
		items: interleave(entries, news).slice(0, SEEDED_ROWS),
		learned: state.picks.length,
		more: false,
	};
}
