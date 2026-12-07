"use client";

import { useEffect, useState } from "react";
import { authClient } from "@/src/lib/auth-client";

/** What the shell shows of the signed-in person. */
export interface Viewer {
	email?: string | null;
	image?: string | null;
	name?: string | null;
	role?: string;
	username?: string | null;
	/** When this account closed the welcome banner, on any device. */
	welcomeClosedAt?: string | null;
}

/**
 * The signed-in person, or null for a visitor, once the browser session has
 * loaded. Until then `signedIn` is the hint of the server (a session cookie
 * came with the request), so the rail and the tab bar draw the right shape
 * at once and nothing moves when the session arrives.
 */
export function useViewer(signedInHint: boolean): {
	signedIn: boolean;
	viewer: Viewer | null;
} {
	const { data, isPending } = authClient.useSession();
	const [mounted, setMounted] = useState(false);

	useEffect(() => {
		setMounted(true);
	}, []);

	if (!mounted || isPending) {
		return { signedIn: signedInHint, viewer: null };
	}
	const viewer = (data?.user as Viewer | undefined) ?? null;
	return { signedIn: Boolean(viewer), viewer };
}
