"use client";

import type { CommunityPost } from "@updatenight/types";
import { cn } from "@updatenight/ui/lib/utils";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { PRIMARY_ACTION } from "@/src/components/gallery/gallery-classes";
import type { NewsStory } from "@/src/components/news/news-card";
import { PickLogo } from "@/src/components/onboarding/pick-tile";
import { apiGet } from "@/src/lib/api";
import {
	type DiscoveryEntry,
	entryGithub,
	entryMaker,
} from "@/src/lib/catalog-entry";
// Types only: the module itself reads the API on the server.
import type { ApiEntry, ApiList } from "@/src/lib/directory-entries";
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
import { loadAccountPicks, useSelfLibrary } from "@/src/lib/self-library-store";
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

/**
 * For you as the account has it, else built here from the picks: entries
 * from the categories of the picks (and of "more like this"), the stories
 * of the picked sources and the news about the picked tools.
 */
async function loadForYou(state: SelfLibraryState): Promise<ForYouItem[]> {
	try {
		const answer = await apiGet<{ items: ApiForYouItem[] }>(
			`${SELF_LIBRARY_API.forYou}?page=1&limit=${SEEDED_ROWS}`
		);
		if (Array.isArray(answer.items) && answer.items.length > 0) {
			return answer.items.map((item) =>
				item.kind === "entry" ? { ...item, entry: toEntry(item.entry) } : item
			);
		}
	} catch {
		// Not on the API yet: build it from the lists there are.
	}
	const skip = new Set([...hiddenIds(state), ...state.picks.map(candidateKey)]);
	const [entries, news] = await Promise.all([
		relatedEntries(state, skip),
		relatedNews(state, skip),
	]);
	return interleave(entries, news).slice(0, SEEDED_ROWS);
}

function picksLine(picks: SelfLibraryPick[]): string {
	const names = picks.map((pick) => pick.name);
	if (names.length <= 2) {
		return names.join(" and ");
	}
	return `${names.slice(0, 2).join(", ")} and ${names.length - 2} more`;
}

/** What For you follows, over its rows, with the way back to the picks. */
function PicksStrip({ picks }: { picks: SelfLibraryPick[] }) {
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
					{picksLine(picks)}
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

/**
 * The top of the For you tab: the picks it follows and the rows they bring,
 * over the trending feed. Without picks, an invitation to make some.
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
	const [mounted, setMounted] = useState(false);
	const [items, setItems] = useState<ForYouItem[] | null>(null);

	// Two devices, one account: the picks saved there come here first.
	useEffect(() => {
		setMounted(true);
		loadAccountPicks();
	}, []);

	// Only the picks and the "more like this" choices change the rows; hiding
	// one card takes that card away by itself.
	const seed = useMemo(
		() =>
			JSON.stringify([
				library.picks.map(candidateKey),
				seedCategories(library),
			]),
		[library]
	);

	// The rows follow the seed, not each signal on a card.
	// biome-ignore lint/correctness/useExhaustiveDependencies: the seed stands for the library here
	useEffect(() => {
		if (!mounted || library.picks.length === 0) {
			setItems(null);
			return;
		}
		let live = true;
		loadForYou(library).then((rows) => {
			if (live) {
				setItems(rows);
			}
		});
		return () => {
			live = false;
		};
	}, [mounted, seed]);

	// The stories shown up here are left out of the feed under it.
	useEffect(() => {
		onStories?.(
			new Set(
				(items ?? []).flatMap((item) =>
					item.kind === "news" ? [item.story._id] : []
				)
			)
		);
	}, [items, onStories]);

	if (!mounted) {
		return null;
	}
	if (library.picks.length === 0) {
		return <PickInvite />;
	}
	return (
		<div className="mb-2">
			<PicksStrip picks={library.picks} />
			{items && items.length > 0 && (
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
			)}
		</div>
	);
}
