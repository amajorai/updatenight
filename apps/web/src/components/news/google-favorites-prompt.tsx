"use client";

import { cn } from "@updatenight/ui/lib/utils";
import { ArrowUpRight, X } from "lucide-react";
import { useEffect, useState } from "react";

/**
 * Google's own link to add a site to a reader's favorites ("preferred
 * sources") in Search. From developers.google.com/search/docs/appearance/
 * preferred-sources. The domain is the live one, the one Google lists.
 */
export const GOOGLE_FAVORITES_URL =
	"https://www.google.com/preferences/favorites?q=updatenight.com";

/** Set once the reader hides the prompt; it then stays hidden here. */
export const GOOGLE_FAVORITES_HIDDEN_KEY = "un_google_favorites_hidden";

function hiddenHere(): boolean {
	try {
		return localStorage.getItem(GOOGLE_FAVORITES_HIDDEN_KEY) === "1";
	} catch {
		return false;
	}
}

/**
 * One quiet line under a news story: add Update Night to your favorites in
 * Google Search. It shows only after the page loads and the browser has not
 * hidden it before, so a reader who closed it never sees it flash.
 */
export function GoogleFavoritesPrompt({ className }: { className?: string }) {
	const [open, setOpen] = useState(false);

	useEffect(() => {
		setOpen(!hiddenHere());
	}, []);

	function hide() {
		setOpen(false);
		try {
			localStorage.setItem(GOOGLE_FAVORITES_HIDDEN_KEY, "1");
		} catch {
			// Storage is off: hidden for this page only.
		}
	}

	if (!open) {
		return null;
	}

	return (
		<aside
			aria-label="Update Night in Google Search"
			className={cn(
				"flex items-center gap-2 rounded-2xl bg-frame py-2 pr-2 pl-4 text-[14px] text-foreground/60 leading-5",
				className
			)}
			data-google-favorites=""
		>
			<p className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-0.5 py-1">
				<span>See more Update Night in Google Search.</span>
				<a
					className="inline-flex items-center gap-0.5 font-medium text-foreground underline-offset-2 outline-none hover:underline focus-visible:underline"
					href={GOOGLE_FAVORITES_URL}
					rel="noopener noreferrer"
					target="_blank"
				>
					Add to Google favorites
					<ArrowUpRight aria-hidden="true" className="size-3.5 shrink-0" />
					<span className="sr-only"> (opens in a new tab)</span>
				</a>
			</p>
			<button
				aria-label="Hide and do not show again"
				className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-full text-foreground/45 outline-none transition-colors hover:bg-frame-hover hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
				onClick={hide}
				title="Hide"
				type="button"
			>
				<X aria-hidden="true" className="size-4" />
			</button>
		</aside>
	);
}
