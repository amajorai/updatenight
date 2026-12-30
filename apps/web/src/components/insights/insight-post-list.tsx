"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import type {
	InsightPost,
	InsightPostPage,
} from "@updatenight/types/account-insights";
import { Skeleton } from "@updatenight/ui/components/skeleton";
import { useDebouncedCallback } from "@updatenight/ui/hooks/use-debounced-callback";
import { cn } from "@updatenight/ui/lib/utils";
import {
	BarChart3,
	Eye,
	Heart,
	type LucideIcon,
	MessageCircle,
	Share2,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
	pillClass,
	SEARCH_FIELD,
} from "@/src/components/gallery/gallery-classes";
import { apiGet } from "@/src/lib/api";
import {
	DEFAULT_LIST_FILTER,
	INSIGHTS_PATH,
	type InsightListFilter,
	insightPostPath,
	insightPostsApiPath,
	listFilterOf,
} from "@/src/lib/insight-paths";
import { count, counted } from "@/src/lib/insight-text";

const FILTER_KEY = "un:insights:posts";
const SEARCH_DELAY_MS = 300;

const ROW =
	"block rounded-xl px-3 py-2.5 outline-none transition-colors hover:bg-frame focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:bg-frame";

const postedOn = new Intl.DateTimeFormat("en-GB", {
	day: "numeric",
	month: "short",
	timeZone: "Asia/Singapore",
	year: "numeric",
});

function Stat({
	icon: Icon,
	many,
	one,
	value,
}: {
	icon: LucideIcon;
	many: string;
	one: string;
	value: number;
}) {
	const text = counted(value, one, many);
	return (
		<span className="inline-flex items-center gap-1" title={text}>
			<Icon aria-hidden="true" className="size-3.5" />
			<span aria-hidden="true">{count(value)}</span>
			<span className="sr-only">{text}</span>
		</span>
	);
}

function PostRow({ current, post }: { current: boolean; post: InsightPost }) {
	return (
		<li>
			<Link
				aria-current={current ? "page" : undefined}
				className={ROW}
				href={insightPostPath(post.id)}
			>
				<span className="line-clamp-2 break-words text-[14px] text-foreground leading-snug">
					{post.title}
				</span>
				<span className="mt-1 block text-[12.5px] text-foreground/50">
					{postedOn.format(new Date(post.createdAt))}
				</span>
				<span className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[12.5px] text-foreground/60 tabular-nums">
					<Stat icon={Eye} many="views" one="view" value={post.views} />
					<Stat icon={Heart} many="likes" one="like" value={post.likes} />
					<Stat
						icon={MessageCircle}
						many="comments"
						one="comment"
						value={post.replies}
					/>
					<Stat icon={Share2} many="shares" one="share" value={post.shares} />
				</span>
			</Link>
		</li>
	);
}

/** The saved choice of this browser, and a way to change it. */
function useListFilter() {
	const [filter, setFilter] = useState<InsightListFilter | null>(null);
	useEffect(() => {
		let saved: string | null = null;
		try {
			saved = window.localStorage.getItem(FILTER_KEY);
		} catch {
			// storage is blocked: the usual choice
		}
		setFilter(listFilterOf(saved));
	}, []);
	const change = (next: Partial<InsightListFilter>) => {
		const value = { ...(filter ?? DEFAULT_LIST_FILTER), ...next };
		setFilter(value);
		try {
			window.localStorage.setItem(FILTER_KEY, JSON.stringify(value));
		} catch {
			// storage is blocked: the choice lasts as long as the page
		}
	};
	return { change, filter };
}

const NOTHING = {
	posts: "You have no posts yet.",
	replies: "You have no replies yet.",
};

function Rows({ filter, q }: { filter: InsightListFilter; q: string }) {
	const pathname = usePathname();
	const list = useInfiniteQuery({
		getNextPageParam: (last: InsightPostPage) =>
			last.page * last.limit < last.total ? last.page + 1 : undefined,
		initialPageParam: 1,
		queryFn: ({ pageParam }) =>
			apiGet<InsightPostPage>(insightPostsApiPath(filter, q, pageParam)),
		queryKey: ["insight-posts", filter.type, filter.sort, q],
	});
	if (list.isPending) {
		return <RowsLoading />;
	}
	if (!list.data) {
		return (
			<p className="px-3 py-4 text-[14px] text-foreground/55" role="alert">
				Could not load your posts.{" "}
				<button
					className="font-medium text-foreground underline underline-offset-4"
					onClick={() => list.refetch()}
					type="button"
				>
					Try again
				</button>
			</p>
		);
	}
	// A post written meanwhile moves the pages by one, so one can come twice.
	const posts = [
		...new Map(
			list.data.pages
				.flatMap((page) => page.items)
				.map((post) => [post.id, post])
		).values(),
	];
	if (posts.length === 0) {
		return (
			<p className="px-3 py-4 text-[14px] text-foreground/55">
				{q ? "Nothing found." : NOTHING[filter.type]}
			</p>
		);
	}
	return (
		<>
			<ul className="space-y-0.5">
				{posts.map((post) => (
					<PostRow
						current={pathname === insightPostPath(post.id)}
						key={post.id}
						post={post}
					/>
				))}
			</ul>
			{list.hasNextPage && (
				<button
					className={pillClass(false, "mt-3 ml-3 pointer-coarse:min-h-11")}
					disabled={list.isFetchingNextPage}
					onClick={() => list.fetchNextPage()}
					type="button"
				>
					{list.isFetchingNextPage ? "Loading..." : "Show more"}
				</button>
			)}
		</>
	);
}

function RowsLoading() {
	return (
		<div className="space-y-3 px-3 py-2" role="status">
			<span className="sr-only">Loading your posts</span>
			{["a", "b", "c", "d", "e"].map((row) => (
				<div className="space-y-2" key={row}>
					<Skeleton className="h-4 w-full rounded-md" />
					<Skeleton className="h-3 w-2/3 rounded-md" />
				</div>
			))}
		</div>
	);
}

/**
 * The own posts beside the overview: search, Overview, then posts or replies
 * by date or by views. The choice is kept for the next visit.
 */
export function InsightPostList() {
	const pathname = usePathname();
	const { change, filter } = useListFilter();
	const [q, setQ] = useState("");
	const search = useDebouncedCallback(
		(value: string) => setQ(value.trim()),
		SEARCH_DELAY_MS
	);
	const shown = filter ?? DEFAULT_LIST_FILTER;
	return (
		<div className="space-y-3">
			<input
				aria-label="Search your posts"
				className={cn(SEARCH_FIELD, "w-full pointer-coarse:h-11")}
				maxLength={80}
				onChange={(event) => search(event.target.value)}
				placeholder="Search your posts"
				type="search"
			/>
			<Link
				aria-current={pathname === INSIGHTS_PATH ? "page" : undefined}
				className={cn(
					ROW,
					"flex min-h-11 items-center gap-2.5 font-medium text-[14px]"
				)}
				href={INSIGHTS_PATH}
			>
				<BarChart3 aria-hidden="true" className="size-4" />
				Overview
			</Link>
			<fieldset className="flex flex-wrap gap-1.5">
				<legend className="sr-only">What to list</legend>
				{(["posts", "replies"] as const).map((type) => (
					<button
						aria-pressed={shown.type === type}
						className={pillClass(
							shown.type === type,
							"pointer-coarse:min-h-11"
						)}
						key={type}
						onClick={() => change({ type })}
						type="button"
					>
						{type === "posts" ? "Posts" : "Replies"}
					</button>
				))}
			</fieldset>
			<fieldset className="flex flex-wrap gap-1.5">
				<legend className="sr-only">Order</legend>
				{(["latest", "views"] as const).map((sort) => (
					<button
						aria-pressed={shown.sort === sort}
						className={pillClass(
							shown.sort === sort,
							"pointer-coarse:min-h-11"
						)}
						key={sort}
						onClick={() => change({ sort })}
						type="button"
					>
						{sort === "latest" ? "Latest" : "Most viewed"}
					</button>
				))}
			</fieldset>
			{filter ? <Rows filter={filter} q={q} /> : <RowsLoading />}
			<p className="px-3 text-[12.5px] text-foreground/50">
				Shares are those of signed-in members in the last 180 days.
			</p>
		</div>
	);
}
