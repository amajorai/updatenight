"use client";

import type { SavedItem, SavedItemsPage } from "@updatenight/types";
import { cn } from "@updatenight/ui/lib/utils";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { forgetKeptPagesAction } from "@/src/actions/kept-pages";
import {
	postExcerpt,
	postPath,
} from "@/src/components/community/thread/thread-model";
import { ErrorState } from "@/src/components/error-state";
import { SECONDARY_ACTION } from "@/src/components/gallery/gallery-classes";
import { SaveMark } from "@/src/components/motion/save-mark";
import { TimeAgo } from "@/src/components/time-ago";
import { apiGet } from "@/src/lib/api";
import { problemText } from "@/src/lib/api-error";
import { articlePath } from "@/src/lib/articles";
import { itemSaveKey, sendItemSave } from "@/src/lib/item-saves";
import { itemSaves, useAllLiveState } from "@/src/lib/live-state";
import { newsItemPath } from "@/src/lib/news";
import { withKeys } from "@/src/lib/shortcuts/list";
import { NO_SAVED_ITEMS, SAVED_ITEMS_PART } from "./saved-items-part";

const keyOf = (item: SavedItem) => itemSaveKey(item.type, item.id);

/** What it is, in a word, and its own page. */
function placeOf(item: SavedItem): { href: string; word: string } {
	if (item.type === "news") {
		return { href: newsItemPath(item.id), word: "News" };
	}
	if (item.kind === "article") {
		return { href: articlePath(item.id), word: "Article" };
	}
	return {
		href: postPath(item.id),
		word: item.kind === "reply" ? "Reply" : "Post",
	};
}

/** The title of a story or an article, else the first words of the post. */
function titleOf(item: SavedItem): string {
	return (
		item.title ??
		(postExcerpt(item.text) || `${placeOf(item).word} by ${item.by}`)
	);
}

/**
 * The saved posts and stories the Library loaded, without the ones that were
 * taken out in this tab, here or on their own page.
 */
export function useSavedItems(initial: SavedItemsPage | null) {
	const first = initial ?? NO_SAVED_ITEMS;
	const [loaded, setLoaded] = useState(first.items);
	const [nextBefore, setNextBefore] = useState(first.nextBefore);
	const [loading, setLoading] = useState(false);
	const live = useAllLiveState(itemSaves);
	const items = loaded.filter((item) => {
		const key = keyOf(item);
		// Only a press here hides a row: what an older page was told does not.
		return live.get(key) !== false || itemSaves.touchedAt(key) === undefined;
	});

	async function loadMore() {
		if (!nextBefore || loading) {
			return;
		}
		setLoading(true);
		try {
			const part = await apiGet<SavedItemsPage>(
				`/api/library/items?limit=${SAVED_ITEMS_PART}&before=${nextBefore}`
			);
			setLoaded((current) => [...current, ...part.items]);
			setNextBefore(part.nextBefore);
		} catch (error) {
			toast.error(problemText(error, "Could not load more. Try again."));
		} finally {
			setLoading(false);
		}
	}

	return {
		failed: initial === null,
		items,
		loading,
		loadMore: nextBefore ? loadMore : null,
		total: (first.total ?? first.items.length) - (loaded.length - items.length),
	};
}

async function change(item: SavedItem, saved: boolean) {
	try {
		await sendItemSave(keyOf(item), saved);
		// Back to the Library shows it as it is now.
		forgetKeptPagesAction().catch(() => undefined);
		return true;
	} catch (error) {
		toast.error(problemText(error, "Could not change Saved. Try again."));
		return false;
	}
}

async function remove(item: SavedItem) {
	if (await change(item, false)) {
		toast("Removed from Saved", {
			action: { label: "Undo", onClick: () => change(item, true) },
		});
	}
}

function ItemRow({ item }: { item: SavedItem }) {
	const title = titleOf(item);
	const { href, word } = placeOf(item);
	return (
		<li
			className="flex items-start gap-3 rounded-2xl bg-frame p-3 sm:p-4"
			data-key-row=""
		>
			<div className="min-w-0 flex-1">
				<Link
					className="line-clamp-2 break-words rounded-sm font-medium text-[15px] text-foreground leading-snug underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
					data-key-open=""
					href={href}
				>
					{title}
				</Link>
				<p className="mt-0.5 flex min-w-0 items-center gap-x-1.5 text-[12.5px] text-foreground/60">
					<span className="truncate">{item.by}</span>
					<span aria-hidden="true">·</span>
					<span>{word}</span>
					<span aria-hidden="true">·</span>
					<TimeAgo className="shrink-0" value={item.postedAt} />
				</p>
			</div>
			<button
				aria-label={`Remove ${title} from Saved`}
				className="flex pointer-coarse:size-11 size-9 shrink-0 items-center justify-center rounded-full text-foreground outline-none transition-colors hover:bg-background focus-visible:ring-2 focus-visible:ring-ring"
				data-key-action="save"
				onClick={() => remove(item)}
				title={withKeys("Remove from Saved", "item.save")}
				type="button"
			>
				<SaveMark className="size-5" saved saves={0} />
			</button>
		</li>
	);
}

/** The posts, articles and news stories the person saved with the bookmark. */
export function LibraryItemsSection({
	saved,
}: {
	saved: ReturnType<typeof useSavedItems>;
}) {
	if (saved.failed) {
		return (
			<div className="mb-10">
				<ErrorState
					description="We could not load the posts and stories you saved. They are still there. Try again in a moment."
					title="Saved posts did not load"
				/>
			</div>
		);
	}
	if (saved.items.length === 0 && !saved.loadMore) {
		return null;
	}
	return (
		<section aria-labelledby="saved-items-title" className="mb-10">
			<h2
				className="mb-4 font-medium text-[18px] text-foreground"
				id="saved-items-title"
			>
				Saved posts and stories
			</h2>
			<ul aria-busy={saved.loading} className="flex flex-col gap-2">
				{saved.items.map((item) => (
					<ItemRow item={item} key={keyOf(item)} />
				))}
			</ul>
			{saved.loadMore && (
				<button
					className={cn(SECONDARY_ACTION, "mt-4")}
					disabled={saved.loading}
					onClick={saved.loadMore}
					type="button"
				>
					{saved.loading ? "Loading" : "Show more"}
				</button>
			)}
		</section>
	);
}
