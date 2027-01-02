"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useInAuthDialog } from "@/src/components/auth-dialog";
import { authClient } from "@/src/lib/auth-client";
import {
	authDialogReturnPath,
	authReturnPath,
} from "@/src/lib/auth-return-path";
import { useOnline } from "@/src/lib/offline/use-online";
import { pageUnderDialog } from "@/src/lib/page-under-dialog";
import { pendingActionFor } from "@/src/lib/pending-action";
import { useSignInProviders } from "./use-sign-in-provider";

/**
 * State the auth pages share: the redirect, its safe path, what was pressed
 * before it, the social sign-ins, loading and connection. In the dialog the
 * safe path falls back to the page under it, and the form shows at once: the
 * dialog only opens in the browser, so there is no server markup to match
 * first.
 */
export function useAuthPage() {
	const redirect = useSearchParams().get("redirect") ?? undefined;
	const { isPending } = authClient.useSession();
	const [isMounted, setIsMounted] = useState(false);
	// Somebody who comes back to this tab is looked up again. The form stays.
	const [wasLookedUp, setWasLookedUp] = useState(false);
	const online = useOnline();
	const inDialog = useInAuthDialog();
	const providers = useSignInProviders();

	useEffect(() => {
		setIsMounted(true);
	}, []);

	useEffect(() => {
		if (!isPending) {
			setWasLookedUp(true);
		}
	}, [isPending]);

	return {
		/** What they pressed on the page, done once they are signed in. */
		action: pendingActionFor(redirect),
		inDialog,
		online,
		pending:
			!(isMounted || inDialog) ||
			(isPending && !wasLookedUp) ||
			providers === null,
		providers: providers ?? [],
		redirect,
		returnPath: inDialog
			? authDialogReturnPath(redirect, pageUnderDialog())
			: authReturnPath(redirect),
	};
}

/** Link to the other auth page, keeping the redirect. */
export function authPageHref(
	page: "/login" | "/signup" | "/forgot-password",
	redirect?: string
) {
	return redirect ? `${page}?redirect=${encodeURIComponent(redirect)}` : page;
}
