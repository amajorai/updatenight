"use client";

import { useRouter } from "next/navigation";
import { useCallback } from "react";
import {
	loginHref,
	signUpHref,
} from "@/src/components/community/thread/thread-model";
import { loadSignInProviders } from "@/src/hooks/use-sign-in-provider";
import { authReturnPath } from "@/src/lib/auth-return-path";
import {
	type PendingAction,
	pathnameOf,
	rememberAction,
} from "@/src/lib/pending-action";

interface AccountFirstOptions {
	/** "login" for a member whose session ended; a visitor signs up. */
	page?: "login" | "signup";
	/** The caller's own address of the page, for its #hash. */
	returnTo?: string;
}

/**
 * The page somebody is on, with its query. A `returnTo` of the same page adds
 * the part of it they were at; of another page it says nothing, since an
 * action is done where it was pressed.
 */
export function pathHere(
	{ pathname, search }: Pick<Location, "pathname" | "search">,
	returnTo?: string
): string {
	const hash =
		returnTo?.includes("#") && pathnameOf(returnTo) === pathname
			? returnTo.slice(returnTo.indexOf("#"))
			: "";
	return authReturnPath(`${pathname}${search}${hash}`);
}

/**
 * For a press that needs an account: keeps what was pressed and opens the
 * sign-up dialog. It is done once the person is signed in and back here
 * (pending-action-runner.tsx).
 */
export function useAccountFirst() {
	const router = useRouter();
	return useCallback(
		(
			action: PendingAction,
			{ page = "signup", returnTo }: AccountFirstOptions = {}
		) => {
			const path = pathHere(window.location, returnTo);
			rememberAction(action, path);
			// Asked early, so the dialog has its buttons when it opens.
			loadSignInProviders();
			router.push(page === "login" ? loginHref(path) : signUpHref(path));
		},
		[router]
	);
}
