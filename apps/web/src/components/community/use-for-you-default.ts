"use client";

import { type RefObject, useEffect, useRef } from "react";
import {
	type FeedSort,
	FOR_YOU_COOKIE,
	FOR_YOU_MAX_AGE,
	hasSetForYou,
} from "@/src/lib/feed-sort";
import {
	loadAccountPicks,
	selfLibraryNow,
	useSelfLibrary,
} from "@/src/lib/self-library-store";

/** Whether this browser has the cookie that For you is set. */
function hasForYouCookie(): boolean {
	return document.cookie
		.split("; ")
		.some((part) => part.startsWith(`${FOR_YOU_COOKIE}=`));
}

/**
 * Keeps the cookie in step with the picks of this browser, so the server
 * opens the next visit on the right tab.
 */
function syncForYouCookie(forYouSet: boolean) {
	if (forYouSet) {
		// biome-ignore lint/suspicious/noDocumentCookie: the Cookie Store API is not in every browser yet
		document.cookie = `${FOR_YOU_COOKIE}=1; Max-Age=${FOR_YOU_MAX_AGE}; Path=/; SameSite=Lax`;
	} else if (hasForYouCookie()) {
		// biome-ignore lint/suspicious/noDocumentCookie: the Cookie Store API is not in every browser yet
		document.cookie = `${FOR_YOU_COOKIE}=; Max-Age=0; Path=/; SameSite=Lax`;
	}
}

/**
 * Once the picks are set, For you leads the tabs and is the one the feed
 * opens on. The server knows from the cookie; a browser that set them before
 * the cookie existed, or a second device of the account, gets the cookie
 * here and moves to For you in place, unless the address names a tab or the
 * person already chose one. Gives whether For you leads the tabs.
 */
export function useForYouDefault({
	choose,
	chosen,
	current,
	serverForYouFirst,
	signedIn,
}: {
	/** Moves the feed to a tab in place. */
	choose: (sort: FeedSort) => void;
	/** True once the person picked a tab: the default never moves them after. */
	chosen: RefObject<boolean>;
	/** The tab the feed shows now. */
	current: RefObject<FeedSort>;
	/** The server saw the cookie. */
	serverForYouFirst: boolean;
	signedIn: boolean;
}): boolean {
	const library = useSelfLibrary();
	const forYouFirst = serverForYouFirst || hasSetForYou(library);
	const chooseLatest = useRef(choose);
	chooseLatest.current = choose;

	// biome-ignore lint/correctness/useExhaustiveDependencies: runs again when the picks change; the refs hold the rest
	useEffect(() => {
		const forYouSet = hasSetForYou(selfLibraryNow());
		syncForYouCookie(forYouSet);
		if (!forYouSet) {
			if (signedIn && current.current !== "trending") {
				// The account may have picks from another device.
				loadAccountPicks();
			}
			return;
		}
		const named = new URLSearchParams(window.location.search).has("sort");
		if (!(named || chosen.current) && current.current === "recent") {
			chosen.current = true;
			chooseLatest.current("trending");
		}
	}, [forYouFirst, signedIn]);

	return forYouFirst;
}
