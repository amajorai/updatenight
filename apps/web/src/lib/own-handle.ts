"use client";

import type { BuilderPortfolioResult } from "@updatenight/types";
import { useEffect, useState } from "react";
import { apiGet } from "./api";
import { authClient } from "./auth-client";

/**
 * The handle of the signed-in person's builder profile, asked once per
 * account and page load and shared by every card that needs it.
 */
let asked: { handle: Promise<string | null>; userId: string } | null = null;

function ownHandleOf(userId: string): Promise<string | null> {
	if (asked?.userId !== userId) {
		const handle = apiGet<BuilderPortfolioResult>("/api/community/profile/self")
			.then((result) => result.profile?.handle ?? null)
			.catch(() => {
				// Asked again by the next card, once the network is back.
				asked = null;
				return null;
			});
		asked = { handle, userId };
	}
	return asked.handle;
}

/** True when a post's author handle is the viewer's own. */
export function isOwnHandle(own: string | null, handle: string): boolean {
	return own !== null && own.toLowerCase() === handle.toLowerCase();
}

/**
 * The viewer's own profile handle, so a feed card can tell their posts
 * apart: null for a visitor, until it loads, and for a person with no
 * builder profile yet.
 */
export function useOwnHandle(): string | null {
	const { data } = authClient.useSession();
	const userId = data?.user?.id ?? null;
	const [found, setFound] = useState<{
		handle: string | null;
		userId: string;
	} | null>(null);

	useEffect(() => {
		if (!userId) {
			return;
		}
		let live = true;
		ownHandleOf(userId).then((handle) => {
			if (live) {
				setFound({ handle, userId });
			}
		});
		return () => {
			live = false;
		};
	}, [userId]);

	return userId && found?.userId === userId ? found.handle : null;
}
