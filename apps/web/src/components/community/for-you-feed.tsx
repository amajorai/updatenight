"use client";

import { cn } from "@updatenight/ui/lib/utils";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { PRIMARY_ACTION } from "@/src/components/gallery/gallery-classes";
import { PickLogo } from "@/src/components/onboarding/pick-tile";
import { keepFeedPart } from "@/src/lib/feed-spot";
import { useForYouSignals } from "@/src/lib/for-you-signals";
import {
	candidateKey,
	ONBOARDING_PATH,
	type SelfLibraryPick,
	type SelfLibraryState,
} from "@/src/lib/self-library";
import {
	loadAccountPicks,
	selfLibraryNow,
	useSelfLibrary,
} from "@/src/lib/self-library-store";
import { FeedEntryCard } from "./feed-entry-card";
import { FeedNewsCard } from "./feed-news-card";
import { FeedPostCard } from "./feed-post-card";
import {
	type ForYouItem,
	type ForYouPage,
	itemKey,
	loadForYou,
	loadPage,
	MOST_ROWS,
	SEEDED_ROWS,
} from "./for-you-data";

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
				<span className="block truncate text-[13px] text-foreground/60">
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
							authenticated={authenticated}
							entry={item.entry}
							key={`entry-${item.entry._id}`}
							reason={item.reason}
						/>
					);
				}
				if (item.kind === "news") {
					return (
						<FeedNewsCard
							authenticated={authenticated}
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
	initial,
	onStories,
}: {
	authenticated: boolean;
	/** The rows it had when the reader left the feed, brought back by Back. */
	initial?: ForYouPage;
	/** Gets the ids of the stories For you shows, so the feed under it skips them. */
	onStories?: (ids: Set<string>) => void;
}) {
	const library = useSelfLibrary();
	const signals = useForYouSignals();
	// Back brings rows that were already shown in this tab: they show at once.
	const [mounted, setMounted] = useState(Boolean(initial));
	const [page, setPage] = useState<ForYouPage | null>(initial ?? null);
	const [loadingMore, setLoadingMore] = useState(false);
	const [moreFailed, setMoreFailed] = useState(false);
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
	// The picks the rows Back brought were ranked for: until they change, those
	// rows stay, in the order the reader left them.
	const restoredFor = useRef<string | null>(initial ? seed : null);

	useEffect(() => {
		if (!(mounted && active)) {
			restoredFor.current = null;
			setPage(null);
			return;
		}
		if (restoredFor.current === seed) {
			return;
		}
		restoredFor.current = null;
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
		setMoreFailed(false);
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
			setMoreFailed(true);
		} finally {
			setLoadingMore(false);
		}
	}

	useEffect(() => {
		if (page) {
			keepFeedPart("forYou", page);
		}
	}, [page]);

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
	let moreLabel = moreFailed ? "Try again" : "More for you";
	if (loadingMore) {
		moreLabel = "Finding more…";
	}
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
				<div className="flex flex-col items-center gap-2 px-2 pt-1 pb-3">
					{moreFailed && (
						<p className="text-[13.5px] text-foreground/60" role="alert">
							Could not load more for you.
						</p>
					)}
					<button
						className="inline-flex h-9 items-center rounded-full bg-frame px-4 font-medium text-[13.5px] text-foreground outline-none transition-opacity hover:opacity-80 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
						disabled={loadingMore}
						onClick={loadMore}
						type="button"
					>
						{moreLabel}
					</button>
				</div>
			)}
		</div>
	);
}
