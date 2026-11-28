"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { authClient } from "@/src/lib/auth-client";
import { shouldRegister } from "@/src/lib/offline/config";
import {
	reportSession,
	sendToWorker,
	type WarmItem,
} from "@/src/lib/offline/messages";
import {
	BACK_ONLINE_NOTICE,
	OFFLINE_NOTICE,
	startOnlineWatch,
} from "@/src/lib/offline/online";
import { isOfflinePage } from "@/src/lib/offline/page-policy";
import {
	registerServiceWorker,
	removeOfflineSupport,
} from "@/src/lib/offline/register";
import { useOnline } from "@/src/lib/offline/use-online";

const UPDATE_TOAST_ID = "un-update-ready";
const CONNECTION_TOAST_ID = "un-connection";
const MAX_WARM_ASSETS = 150;
const WARM_REPLY_TIMEOUT_MS = 60_000;

function showUpdateToast(apply: () => void) {
	toast("A new version is ready", {
		action: { label: "Reload", onClick: apply },
		description: "Reload to get the latest version of Update Night.",
		duration: Number.POSITIVE_INFINITY,
		id: UPDATE_TOAST_ID,
	});
}

/**
 * The page that is open was loaded before the worker could see it (first
 * visit) or its copy was just purged. Ask the worker to fetch it once more,
 * together with the build files the browser has loaded for it.
 */
function warmCurrentPage() {
	const { href, origin, pathname, search } = window.location;
	if (!isOfflinePage(pathname, search)) {
		return;
	}
	const items: WarmItem[] = [{ kind: "page", url: href }];
	const seen = new Set<string>();
	for (const entry of performance.getEntriesByType("resource")) {
		if (
			entry.name.startsWith(`${origin}/_next/static/`) &&
			!seen.has(entry.name) &&
			seen.size < MAX_WARM_ASSETS
		) {
			seen.add(entry.name);
			items.push({ kind: "asset", url: entry.name });
		}
	}
	sendToWorker({ type: "un:warm", items }, WARM_REPLY_TIMEOUT_MS);
}

/** Registers the worker, or removes it when the kill switch is set. */
function useServiceWorker(enabled: boolean): boolean {
	const [active, setActive] = useState(false);

	useEffect(() => {
		const hasServiceWorker = "serviceWorker" in navigator;
		if (
			!shouldRegister({
				enabled,
				hasServiceWorker,
				nodeEnv: process.env.NODE_ENV,
			})
		) {
			// Kill switch, or not a production build: leave nothing behind.
			removeOfflineSupport();
			return;
		}
		let cancelled = false;
		registerServiceWorker(process.env.NEXT_PUBLIC_SERVER_URL, {
			onUpdateReady: showUpdateToast,
		})
			.then((registration) =>
				registration ? navigator.serviceWorker.ready : null
			)
			.then((ready) => {
				if (ready && !cancelled) {
					setActive(true);
				}
			})
			.catch(() => undefined);
		return () => {
			cancelled = true;
		};
	}, [enabled]);

	return active;
}

/**
 * Tells the worker who is signed in, on load and whenever it changes. The
 * worker purges the user scoped caches when the user differs from the one it
 * knows. Nothing is reported while the session is unknown (still loading,
 * request failed, no connection): a failed request must not look like a
 * sign-out.
 */
function useSessionReport(active: boolean) {
	const { data, error, isPending, isRefetching } = authClient.useSession();
	const userId = data?.user?.id ?? null;
	const settled = !(isPending || isRefetching || error);
	const reported = useRef<string | null | undefined>(undefined);

	useEffect(() => {
		if (!(active && settled && navigator.onLine)) {
			return;
		}
		if (reported.current === userId) {
			return;
		}
		reported.current = userId;
		reportSession(userId)
			.then((purged) => {
				if (purged) {
					warmCurrentPage();
				}
			})
			.catch(() => undefined);
	}, [active, settled, userId]);
}

/**
 * Watches the connection. Says once that the app is offline (the pill in the
 * header stays while it is) and gives a short note when it is back.
 */
function useConnectionNotices() {
	const online = useOnline();
	const wasOffline = useRef(false);

	useEffect(() => startOnlineWatch(), []);

	useEffect(() => {
		if (!online) {
			wasOffline.current = true;
			toast(OFFLINE_NOTICE, { duration: 5000, id: CONNECTION_TOAST_ID });
			return;
		}
		if (wasOffline.current) {
			wasOffline.current = false;
			toast.success(BACK_ONLINE_NOTICE, {
				duration: 3000,
				id: CONNECTION_TOAST_ID,
			});
		}
	}, [online]);
}

/**
 * Mounted once in app/providers.tsx. `enabled` is false when the kill switch
 * NEXT_PUBLIC_OFFLINE is "0".
 */
export function OfflineRuntime({ enabled }: { enabled: boolean }) {
	const active = useServiceWorker(enabled);
	useSessionReport(active);
	useConnectionNotices();
	return null;
}
