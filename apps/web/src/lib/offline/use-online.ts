"use client";

import { useSyncExternalStore } from "react";
import { toast } from "sonner";
import { getOnline, NEEDS_CONNECTION, subscribeOnline } from "./online";

const NEEDS_CONNECTION_TOAST_ID = "un-needs-connection";

function getServerOnline(): boolean {
	return true;
}

/** True while the app has a working connection. Always true on the server. */
export function useOnline(): boolean {
	return useSyncExternalStore(subscribeOnline, getOnline, getServerOnline);
}

/**
 * For submit handlers of actions that need the network. Returns true when
 * there is a connection. Without one it tells the visitor and returns false,
 * so the handler can stop before it shows a spinner or a raw error.
 */
export function requireConnection(): boolean {
	const offline =
		!getOnline() ||
		(typeof navigator !== "undefined" && navigator.onLine === false);
	if (offline) {
		toast.error(NEEDS_CONNECTION, { id: NEEDS_CONNECTION_TOAST_ID });
		return false;
	}
	return true;
}
