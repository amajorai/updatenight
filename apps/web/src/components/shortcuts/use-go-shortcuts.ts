"use client";

import { useRouter } from "next/navigation";
import { COMPOSE_HREF, requestCompose } from "@/src/lib/compose-events";
import { HOME_HREF, SAVED_HREF } from "@/src/lib/nav";
import {
	SHORTCUT_IDS,
	type ShortcutId,
	shortcutOf,
} from "@/src/lib/shortcuts/list";
import { useShortcuts } from "@/src/lib/shortcuts/use-shortcuts";

/** The pages of a signed-in person. Messages: see user-menu.tsx. */
const OWN_PAGES = [SAVED_HREF, "/insights", "/profile", "/account"];

/**
 * The keys that open a page ("G then N") and write a post: for the pages the
 * menus of this person lead to, and no other. `sections` are those of the
 * rail; `off` is for a page that has no rail.
 */
export function useGoShortcuts({
	off,
	pathname,
	sections,
	signedIn,
}: {
	off: boolean;
	pathname: string;
	sections: readonly string[];
	signedIn: boolean;
}): void {
	const router = useRouter();
	const open = new Set([
		HOME_HREF,
		...sections,
		...(signedIn ? OWN_PAGES : []),
	]);
	const actions: Partial<Record<ShortcutId, () => void>> = {};
	for (const id of off ? [] : SHORTCUT_IDS) {
		const { path } = shortcutOf(id);
		if (path && open.has(path)) {
			actions[id] = () => router.push(path);
		}
	}
	if (signedIn && !off) {
		// As the Post button does: the feed has the composer.
		actions.write = () => {
			if (pathname === HOME_HREF) {
				requestCompose();
			} else {
				router.push(COMPOSE_HREF);
			}
		};
	}
	useShortcuts(actions);
}
