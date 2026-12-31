"use client";

import { cn } from "@updatenight/ui/lib/utils";
import Link from "next/link";
import { unstable_isUnrecognizedActionError } from "next/navigation";
import {
	type ReactNode,
	Suspense,
	startTransition,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import {
	pagesToRestore,
	recallListMemory,
	rememberList,
} from "@/src/lib/list-memory";
import { nearsEnd, scrollArea, viewTopOf } from "@/src/lib/scroll-area";

/** Start loading the next page this far before the end of the list. */
const PRELOAD_MARGIN = "1200px 0px";

const MORE_LINK =
	"inline-flex h-9 items-center rounded-full bg-frame px-4 text-[13.5px] text-foreground transition-colors hover:bg-frame-hover";

/** "stale": the site was updated since this page was opened (#260). */
type Status = "idle" | "loading" | "error" | "stale";

export interface InfiniteListProps {
	/** The cards of the first page, rendered on the server. */
	children: ReactNode;
	/** Classes of the grid that holds every page of cards. */
	className?: string;
	/**
	 * Renders the cards of one page; a bound server action. Null when the
	 * server runs a newer build than this page.
	 */
	loadPage: (page: number) => Promise<ReactNode>;
	/** Address of the page after the first, for crawlers and clicks without JS. */
	nextHref?: string;
	/** Names the list for screen readers, as "Loading more stories". */
	noun?: string;
	/** The page the server rendered first. */
	page: number;
	/** How many pages the list fills. */
	pages: number;
}

interface LoadedPage {
	key: number;
	node: ReactNode;
}

/** The cards of these pages in order; null when the server has a newer build. */
async function loadPages(
	keys: number[],
	loadPage: InfiniteListProps["loadPage"]
): Promise<LoadedPage[] | null> {
	const parts: LoadedPage[] = [];
	for (const key of keys) {
		const node = await loadPage(key);
		if (node === null) {
			return null;
		}
		parts.push({ key, node });
	}
	return parts;
}

/** An action the server no longer knows also means a newer build. */
function failedStatus(error: unknown): Status {
	return unstable_isUnrecognizedActionError(error) ? "stale" : "error";
}

/**
 * A grid of cards that loads the next page as the reader nears its end.
 * The first page comes from the server; later pages come from `loadPage`,
 * which returns the same cards, so every page looks the same. A plain link
 * to the next page stays under the grid until JavaScript takes over.
 */
export function InfiniteList({
	children,
	className,
	loadPage,
	nextHref,
	noun = "items",
	page,
	pages,
}: InfiniteListProps) {
	const [loaded, setLoaded] = useState<LoadedPage[]>([]);
	const [next, setNext] = useState(page + 1);
	const [status, setStatus] = useState<Status>("idle");
	const busy = useRef(false);
	// The newest page asked for. Its cards join in a transition, which can take
	// a while on a long list; until then `next` is still that page, and it was
	// asked for and added a second time.
	const asked = useRef(page);
	const sentinel = useRef<HTMLDivElement>(null);
	const done = next > pages;

	const loadNext = useCallback(async () => {
		if (busy.current || next > pages || next <= asked.current) {
			return;
		}
		busy.current = true;
		asked.current = next;
		setStatus("loading");
		try {
			const node = await loadPage(next);
			if (node === null) {
				asked.current = next - 1;
				setStatus("stale");
				return;
			}
			// A new page can suspend while its client code loads. As a
			// transition, React keeps the cards on screen meanwhile instead of
			// showing the route's loading skeleton, which shrank the list to one
			// screen and threw the reader back to the top.
			startTransition(() => {
				setLoaded((list) => [...list, { key: next, node }]);
				setNext(next + 1);
				setStatus("idle");
			});
		} catch (error) {
			asked.current = next - 1;
			setStatus(failedStatus(error));
		} finally {
			busy.current = false;
		}
	}, [loadPage, next, pages]);

	// Back, Forward and reload bring the reader to where they were: the pages
	// they had loaded come again, then the scroll goes back to their card.
	// Nothing is remembered until that is done, so the restore's own scroll
	// to the top never counts as the reader's place.
	const restoring = useRef(true);
	const nextRef = useRef(next);
	nextRef.current = next;
	const [restoreTop, setRestoreTop] = useState<number | null>(null);

	// biome-ignore lint/correctness/useExhaustiveDependencies: once, for the pages the server sent
	useEffect(() => {
		const memory = recallListMemory();
		if (!memory) {
			restoring.current = false;
			rememberList({ pages: page, top: 0 });
			return;
		}
		const later = pagesToRestore(memory, page, pages);
		if (later.length === 0) {
			setRestoreTop(memory.top);
			return;
		}
		let cancelled = false;
		busy.current = true;
		setStatus("loading");
		(async () => {
			try {
				const parts = await loadPages(later, loadPage);
				if (cancelled) {
					return;
				}
				if (!parts) {
					restoring.current = false;
					setStatus("stale");
					return;
				}
				startTransition(() => {
					setLoaded(parts);
					setNext((later.at(-1) ?? page) + 1);
					setStatus("idle");
					setRestoreTop(memory.top);
				});
			} catch (error) {
				if (!cancelled) {
					restoring.current = false;
					setStatus(failedStatus(error));
				}
			} finally {
				busy.current = false;
			}
		})();
		return () => {
			cancelled = true;
		};
	}, []);

	useEffect(() => {
		const target = sentinel.current;
		if (restoreTop === null || !target) {
			return;
		}
		(scrollArea(target) ?? window).scrollTo({
			behavior: "instant",
			top: restoreTop,
		});
		restoring.current = false;
		setRestoreTop(null);
	}, [restoreTop]);

	useEffect(() => {
		const target = sentinel.current;
		if (!target) {
			return;
		}
		const area = scrollArea(target);
		let frame = 0;
		const save = () => {
			frame = 0;
			// A list being restored or already gone keeps what was remembered.
			if (restoring.current || !target.isConnected) {
				return;
			}
			rememberList({
				pages: nextRef.current - 1,
				top: area ? area.scrollTop : window.scrollY,
			});
		};
		const onScroll = () => {
			frame ||= requestAnimationFrame(save);
		};
		(area ?? window).addEventListener("scroll", onScroll, { passive: true });
		return () => {
			(area ?? window).removeEventListener("scroll", onScroll);
			cancelAnimationFrame(frame);
		};
	}, []);

	// biome-ignore lint/correctness/useExhaustiveDependencies: on each page loaded after the first
	useEffect(() => {
		const target = sentinel.current;
		if (restoring.current || !target || next === page + 1) {
			return;
		}
		const area = scrollArea(target);
		rememberList({
			pages: next - 1,
			top: area ? area.scrollTop : window.scrollY,
		});
	}, [next]);

	useEffect(() => {
		const target = sentinel.current;
		if (!target || done || status === "error" || status === "stale") {
			return;
		}
		// The page scrolls inside its own area, not the window. Watching from
		// that area lets the margin start the next page early; from the window
		// the area clips the margin away and the next page waited for the
		// reader to reach the end.
		const root = scrollArea(target);
		const observer = new IntersectionObserver(
			(entries) => {
				const top = viewTopOf(root);
				if (entries.some((entry) => nearsEnd(entry, top))) {
					loadNext();
				}
			},
			{ root, rootMargin: PRELOAD_MARGIN }
		);
		observer.observe(target);
		return () => observer.disconnect();
	}, [done, loadNext, status]);

	return (
		<>
			<div className={className}>
				{children}
				{loaded.map((part) => (
					<InfinitePage key={part.key}>{part.node}</InfinitePage>
				))}
			</div>
			<div
				aria-live="polite"
				className={cn(
					"mt-12 flex min-h-9 items-center justify-center",
					done && "hidden"
				)}
				ref={sentinel}
			>
				{status === "error" && (
					<button className={MORE_LINK} onClick={loadNext} type="button">
						Could not load more. Try again
					</button>
				)}
				{status === "stale" && (
					<button
						className={MORE_LINK}
						onClick={() => window.location.reload()}
						type="button"
					>
						Update Night was updated. Reload to see more
					</button>
				)}
				{status === "loading" && (
					<span className="text-[13.5px] text-foreground/60">
						Loading more {noun}
					</span>
				)}
				{status === "idle" && !done && nextHref && (
					<Link
						className={MORE_LINK}
						href={nextHref}
						onClick={(event) => {
							event.preventDefault();
							loadNext();
						}}
						rel="next"
					>
						More {noun}
					</Link>
				)}
			</div>
		</>
	);
}

/**
 * One loaded page; `display: contents` keeps its cards in the parent grid.
 * Its own boundary keeps a page that suspends from reaching the route's
 * loading skeleton.
 */
function InfinitePage({ children }: { children: ReactNode }) {
	return (
		<div className="contents">
			<Suspense fallback={null}>{children}</Suspense>
		</div>
	);
}
