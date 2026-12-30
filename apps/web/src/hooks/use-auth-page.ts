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

/**
 * State the auth pages share: the redirect, its safe path, loading and
 * connection. In the dialog the safe path falls back to the page under it,
 * and the form shows at once: the dialog only opens in the browser, so
 * there is no server markup to match first.
 */
export function useAuthPage() {
	const redirect = useSearchParams().get("redirect") ?? undefined;
	const { isPending } = authClient.useSession();
	const [isMounted, setIsMounted] = useState(false);
	const online = useOnline();
	const inDialog = useInAuthDialog();

	useEffect(() => {
		setIsMounted(true);
	}, []);

	return {
		inDialog,
		online,
		pending: !(isMounted || inDialog) || isPending,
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
