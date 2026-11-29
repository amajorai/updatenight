"use client";

import { useEffect } from "react";
import { authClient } from "@/src/lib/auth-client";
import { ownReferralCodeAction } from "@/src/lib/referral/actions";
import {
	encodeCachedShareRef,
	parseCachedShareRef,
	SHARE_REF_CACHE_KEY,
} from "@/src/lib/referral/program";
import { setShareRef } from "@/src/lib/share/ref";

function readCache(): string | null {
	try {
		return sessionStorage.getItem(SHARE_REF_CACHE_KEY);
	} catch {
		return null;
	}
}

function writeCache(value: string | null): void {
	try {
		if (value === null) {
			sessionStorage.removeItem(SHARE_REF_CACHE_KEY);
		} else {
			sessionStorage.setItem(SHARE_REF_CACHE_KEY, value);
		}
	} catch {
		// Storage can be blocked. The code is then asked for once per page load.
	}
}

/**
 * Keeps `getShareRef()` filled with the signed-in visitor's own referral
 * code, so the share links they make carry it. The code is asked for once
 * per tab and user, and cleared the moment the visitor signs out.
 */
export function ShareRefSync() {
	const { data: session, isPending } = authClient.useSession();
	const userId = session?.user?.id ?? null;

	useEffect(() => {
		if (isPending) {
			return;
		}
		if (!userId) {
			setShareRef(null);
			writeCache(null);
			return;
		}
		const cached = parseCachedShareRef(readCache(), userId);
		if (cached) {
			setShareRef(cached);
			return;
		}
		// Another user's code may still be held from before a switch of accounts.
		setShareRef(null);
		let cancelled = false;
		ownReferralCodeAction()
			.then((code) => {
				if (cancelled || !code) {
					return;
				}
				setShareRef(code);
				writeCache(encodeCachedShareRef(userId, code));
			})
			.catch(() => {
				// Share links work without a ref.
			});
		return () => {
			cancelled = true;
		};
	}, [isPending, userId]);

	return null;
}
