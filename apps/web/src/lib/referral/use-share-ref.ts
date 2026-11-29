"use client";

import { useSyncExternalStore } from "react";
import {
	getServerShareRef,
	getShareRef,
	subscribeShareRef,
} from "@/src/lib/share/ref";

/**
 * `getShareRef()` for a component: null while the page hydrates (as on the
 * server), then the signed-in visitor's code, and it follows sign-in and
 * sign-out. Share components should read the ref through this hook, so
 * their links pick the code up when it arrives.
 */
export function useShareRef(): string | null {
	return useSyncExternalStore(
		subscribeShareRef,
		getShareRef,
		getServerShareRef
	);
}
