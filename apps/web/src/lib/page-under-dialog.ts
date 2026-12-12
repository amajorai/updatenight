"use client";

import {
	usePathname,
	useSearchParams,
	useSelectedLayoutSegments,
} from "next/navigation";
import { useEffect } from "react";
import { authDialogPage } from "./auth-dialog-route";

/**
 * The address (path and query) of the last page shown with no auth dialog
 * over it. While a dialog is open, that is the page under it. Browser only.
 */
let pageUnder: string | null = null;

/** The page under the open auth dialog, or null before any page was shown. */
export function pageUnderDialog(): string | null {
	return pageUnder;
}

/**
 * True while sign in, sign up or a password page is open as a dialog. For
 * components of the root layout, which owns the @modal slot.
 */
export function useAuthDialogOpen(): boolean {
	return authDialogPage(useSelectedLayoutSegments("modal")) !== null;
}

/**
 * The path the rail, tab bar, footer and shell go by. While an auth dialog is
 * open the address is /login and the like, but the page under it keeps its
 * rail, tab bar and footer, so they go by that page's path.
 */
export function useShellPathname(): string {
	const pathname = usePathname() ?? "/";
	const open = useAuthDialogOpen();
	if (!open) {
		return pathname;
	}
	return pageUnder?.split("?")[0] || "/";
}

/**
 * Notes each page shown with no dialog over it. In the root layout, inside a
 * Suspense boundary because it reads the query.
 */
export function PageUnderDialogTracker() {
	const pathname = usePathname();
	const search = useSearchParams().toString();
	const open = useAuthDialogOpen();
	useEffect(() => {
		if (!open && pathname) {
			pageUnder = search ? `${pathname}?${search}` : pathname;
		}
	}, [open, pathname, search]);
	return null;
}
