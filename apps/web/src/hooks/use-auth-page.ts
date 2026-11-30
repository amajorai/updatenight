"use client";

import { getSafeRedirectPath } from "@updatenight/auth/redirect";
import { safeRedirect } from "@updatenight/config/security";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { authClient } from "@/src/lib/auth-client";
import { useOnline } from "@/src/lib/offline/use-online";

/** State the login and signup pages share: the redirect, its safe path, loading and connection. */
export function useAuthPage() {
	const redirect = useSearchParams().get("redirect") ?? undefined;
	const { isPending } = authClient.useSession();
	const [isMounted, setIsMounted] = useState(false);
	const online = useOnline();

	useEffect(() => {
		setIsMounted(true);
	}, []);

	return {
		online,
		pending: !isMounted || isPending,
		redirect,
		// Both checks must pass: the shared guard rejects backslashes and control
		// characters, then the URL parse confirms a same-origin path.
		returnPath: getSafeRedirectPath(safeRedirect(redirect)),
	};
}

/** Link to the other auth page, keeping the redirect. */
export function authPageHref(page: "/login" | "/signup", redirect?: string) {
	return redirect ? `${page}?redirect=${encodeURIComponent(redirect)}` : page;
}
