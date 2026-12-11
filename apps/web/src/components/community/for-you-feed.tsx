"use client";

import type { CommunityPost } from "@updatenight/types";
import { cn } from "@updatenight/ui/lib/utils";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { PRIMARY_ACTION } from "@/src/components/gallery/gallery-classes";
import type { NewsStory } from "@/src/components/news/news-card";
import { PickLogo } from "@/src/components/onboarding/pick-tile";
import { apiGet, apiPost } from "@/src/lib/api";
import {
	type DiscoveryEntry,
	entryGithub,
	entryMaker,
} from "@/src/lib/catalog-entry";
// Types only: the module itself reads the API on the server.
import type { ApiEntry, ApiList } from "@/src/lib/directory-entries";
import {
	type ForYouSignal,
	signalsNow,
	useForYouSignals,
} from "@/src/lib/for-you-signals";
import {
	candidateKey,
	feedbackKey,
	hiddenIds,
	ONBOARDING_PATH,
	SELF_LIBRARY_API,
	type SelfLibraryPick,
	type SelfLibraryState,
	seedCategories,
} from "@/src/lib/self-library";
import {
	loadAccountPicks,
	selfLibraryNow,
	useSelfLibrary,
} from "@/src/lib/self-library-store";
import { FeedEntryCard } from "./feed-entry-card";
import { FeedNewsCard } from "./feed-news-card";
import { FeedPostCard } from "./feed-post-card";

/** One row of For you, with why it is there. */
export type ForYouItem =
	| { entry: DiscoveryEntry; kind: "entry"; reason: string }
	| { kind: "news"; reason: string; story: NewsStory }
	| { kind: "post"; post: CommunityPost; reason?: string };

/** An item of GET /api/feed/for-you, before the entry is read into a card. */
type ApiForYouItem =
	| { entry: ApiEntry; kind: "entry"; reason: string }
	| { kind: "news"; reason: string; story: NewsStory }
	| { kind: "post"; post: CommunityPost; reason?: string };

/** An entry of the list API as a card reads it, in the browser. */
function toEntry(raw: ApiEntry): DiscoveryEntry {
	return {
		_id: String(raw._id),
		brand: entryMaker(raw),
		categories: raw.categories ?? [],
		featured: raw.featured ?? false,
		github: entryGithub(raw),
		kind: raw.kind,
		name: raw.name,
		ogImage: raw.ogImage,
		pricing: raw.pricing,
		slug: raw.slug,
		sponsored: raw.sponsored ?? false,
		tagline: raw.tagline,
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
const SEEDED_ROWS = 12;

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
interface ForYouPage {
	items: ForYouItem[];
	/** Things the person did that shaped it, picks included. */
	learned: number;
	more: boolean;
}

const OBJECT_ID = /^[a-f\d]{24}$/i;

/** Rows For you shows at most, with every "More for you". */
const MOST_ROWS = 96;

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
async function loadPage(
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
async function loadForYou(state: SelfLibraryState): Promise<ForYouPage> {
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

/** The newest card action, as `type:id` and what it was. */
function newestFeedback(state: SelfLibraryState): string | null {
	let newest: { at: string; key: string } | null = null;
	for (const [key, record] of Object.entries(state.feedback)) {
		if (!newest || record.at > newest.at) {
			newest = { at: record.at, key: `${key}@${record.action}` };
		}
	}
	return newest?.key ?? null;
}

function picksLine(picks: SelfLibraryPick[]): string {
	const names = picks.map((pick) => pick.name);
	if (names.length <= 2) {
		return names.join(" and ");
	}
	return `${names.slice(0, 2).join(", ")} and ${names.length - 2} more`;
}

/** "Learning from 14 things you did", or nothing yet. */
function learnedLine(done: number): string | null {
	if (done <= 0) {
		return null;
	}
	return `Learning from ${done} ${done === 1 ? "thing" : "things"} you did`;
}

/** What For you follows, over its rows, with the way back to the picks. */
function PicksStrip({
	done,
	picks,
}: {
	/** Taps, reads, likes and saves it learned from, picks left out. */
	done: number;
	picks: SelfLibraryPick[];
}) {
	const learned = learnedLine(done);
	const stack = picks.slice(0, 5);
	return (
		<section
			aria-label="Your picks"
			className="mx-2 mb-2 flex items-center gap-3 rounded-2xl bg-frame p-3 pl-3.5 sm:mx-0"
		>
			<span aria-hidden="true" className="flex shrink-0">
				{stack.map((pick, at) => (
					<PickLogo
						bleed
						candidate={pick}
						className={cn(
							"size-8 rounded-full ring-2 ring-frame",
							at > 0 && "-ml-2.5",
							at > 1 && "hidden sm:flex"
						)}
						key={candidateKey(pick)}
					/>
				))}
			</span>
			<p className="min-w-0 flex-1 text-[14px] leading-snug">
				<span className="block text-pretty font-medium text-foreground">
					Shaped by your {picks.length === 1 ? "pick" : `${picks.length} picks`}
				</span>
				<span className="block truncate text-[13px] text-foreground/55">
					{learned ? (
						<>
							<span className="hidden sm:inline">{picksLine(picks)} · </span>
							{learned}
						</>
					) : (
						picksLine(picks)
					)}
				</span>
			</p>
			<Link
				className="inline-flex h-9 shrink-0 items-center rounded-full bg-background px-3.5 font-medium text-[13.5px] text-foreground outline-none transition-opacity hover:opacity-80 focus-visible:ring-2 focus-visible:ring-ring"
				href={ONBOARDING_PATH}
			>
				Edit picks
			</Link>
		</section>
	);
}

/** For a person without picks: one row that asks for them. */
function PickInvite() {
	return (
		<section
			aria-label="Make For you yours"
			className="mx-2 mb-3 rounded-2xl bg-frame p-4 sm:mx-0 sm:p-5"
		>
			<p className="inline-flex items-center gap-2 font-medium text-[15px] text-foreground">
				<span aria-hidden="true" className="size-2 rounded-full accent-drift" />
				Make For you yours
			</p>
			<p className="mt-1.5 max-w-[28rem] text-[14px] text-foreground/60 leading-relaxed">
				Pick a few tools and news sources you love. This tab leans to them, and
				to what you ask more of.
			</p>
			<Link
				className={cn(PRIMARY_ACTION, "mt-4 h-9 px-4")}
				href={ONBOARDING_PATH}
			>
				Pick what you love
			</Link>
		</section>
	);
}


/** The rows For you shows, one card each. */
function ForYouRows({
	authenticated,
	items,
}: {
	authenticated: boolean;
	items: ForYouItem[];
}) {
	return (
		<div className="un-arrive space-y-1">
			{items.map((item) => {
				if (item.kind === "entry") {
					return (
						<FeedEntryCard
							entry={item.entry}
							key={`entry-${item.entry._id}`}
							reason={item.reason}
						/>
					);
				}
				if (item.kind === "news") {
					return (
						<FeedNewsCard
							key={`news-${item.story._id}`}
							reason={item.reason}
							story={item.story}
							surface="for-you"
						/>
					);
				}
				return (
					<FeedPostCard
						authenticated={authenticated}
						initialPost={item.post}
						key={`post-${item.post.id}`}
						reason={item.reason}
						surface="for-you"
					/>
				);
			})}
		</div>
	);
}

/**
 * The top of the For you tab: the picks it follows and the rows it ranks for
 * the person, over the trending feed. It learns as they go: what they open,
 * read, like, save, reply to and share, and "More like this" or "Not
 * interested" on a card, which re-ranks the rows under that card at once.
 * Without picks, an invitation to make some, over the rows it learned.
 */
export function ForYouFeed({
	authenticated,
	onStories,
}: {
	authenticated: boolean;
	/** Gets the ids of the stories For you shows, so the feed under it skips them. */
	onStories?: (ids: Set<string>) => void;
}) {
	const library = useSelfLibrary();
	const signals = useForYouSignals();
	const [mounted, setMounted] = useState(false);
	const [page, setPage] = useState<ForYouPage | null>(null);
	const [loadingMore, setLoadingMore] = useState(false);
	// The rows, for the card actions, which read them after a render.
	const shown = useRef<ForYouItem[]>([]);
	shown.current = page?.items ?? [];

	// Two devices, one account: the picks saved there come here first.
	useEffect(() => {
		setMounted(true);
		loadAccountPicks();
	}, []);

	// Rows for anyone it can learn about: picks, a signed-in account, or
	// something done on a card in this browser.
	const active =
		library.picks.length > 0 ||
		authenticated ||
		signals.length > 0 ||
		Object.keys(library.feedback).length > 0;

	// The picks start it over; each card action re-ranks below (next effect).
	const seed = useMemo(
		() => JSON.stringify(library.picks.map(candidateKey)),
		[library.picks]
	);

	// biome-ignore lint/correctness/useExhaustiveDependencies: the seed stands for the picks here
	useEffect(() => {
		if (!(mounted && active)) {
			setPage(null);
			return;
		}
		let live = true;
		loadForYou(selfLibraryNow()).then((next) => {
			if (live) {
				setPage(next);
			}
		});
		return () => {
			live = false;
		};
	}, [mounted, active, seed]);

	// "More like this" or "Not interested" on a row: the rows above it stay,
	// the ones under it are ranked again with what that taught.
	const newest = newestFeedback(library);
	const lastNewest = useRef(newest);
	useEffect(() => {
		if (newest === lastNewest.current) {
			return;
		}
		lastNewest.current = newest;
		const key = newest?.slice(0, newest.lastIndexOf("@"));
		const rows = shown.current;
		const at = rows.findIndex((item) => itemKey(item) === key);
		if (!key || at < 0) {
			return;
		}
		const keep = rows.slice(0, at + 1);
		let live = true;
		loadPage(
			selfLibraryNow(),
			keep.map(itemKey),
			Math.min(Math.max(rows.length - keep.length, 4), 24)
		)
			.then((next) => {
				if (live) {
					setPage({ ...next, items: [...keep, ...next.items] });
				}
			})
			.catch(() => {
				// The rows stay as they were; the next load learns it.
			});
		return () => {
			live = false;
		};
	}, [newest]);

	async function loadMore() {
		if (!page || loadingMore) {
			return;
		}
		setLoadingMore(true);
		try {
			const next = await loadPage(
				selfLibraryNow(),
				page.items.map(itemKey),
				SEEDED_ROWS
			);
			setPage((current) => {
				const items = [...(current?.items ?? []), ...next.items];
				return {
					...next,
					items,
					more: next.more && items.length < MOST_ROWS,
				};
			});
		} catch {
			setPage((current) => (current ? { ...current, more: false } : current));
		} finally {
			setLoadingMore(false);
		}
	}

	// The stories shown up here are left out of the feed under it.
	useEffect(() => {
		onStories?.(
			new Set(
				(page?.items ?? []).flatMap((item) =>
					item.kind === "news" ? [item.story._id] : []
				)
			)
		);
	}, [page, onStories]);

	if (!mounted) {
		return null;
	}
	const items = page?.items ?? [];
	return (
		<div className="mb-2">
			{library.picks.length > 0 ? (
				<PicksStrip
					done={Math.max(0, (page?.learned ?? 0) - library.picks.length)}
					picks={library.picks}
				/>
			) : (
				<PickInvite />
			)}
			{items.length > 0 && (
				<ForYouRows authenticated={authenticated} items={items} />
			)}
			{page?.more && (
				<div className="flex justify-center px-2 pt-1 pb-3">
					<button
						className="inline-flex h-9 items-center rounded-full bg-frame px-4 font-medium text-[13.5px] text-foreground outline-none transition-opacity hover:opacity-80 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
						disabled={loadingMore}
						onClick={loadMore}
						type="button"
					>
						{loadingMore ? "Finding more…" : "More for you"}
					</button>
				</div>
			)}
		</div>
	);
}