"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { apiBase } from "@/src/lib/api-base";
import { authClient } from "@/src/lib/auth-client";
import { refreshCatalogWhenIdle } from "@/src/lib/offline/catalog-store";
import { shouldRegister } from "@/src/lib/offline/config";
import {
	reportSession,
	sendToWorker,
	subscribeWorkerEvents,
	type WarmItem,
} from "@/src/lib/offline/messages";
import {
	BACK_ONLINE_NOTICE,
	OFFLINE_NOTICE,
	startOnlineWatch,
} from "@/src/lib/offline/online";
import {
	describeNotSynced,
	notifyOutboxChanged,
	type ReplayReport,
} from "@/src/lib/offline/outbox";
import { replayOutbox } from "@/src/lib/offline/outbox-sync";
import { isOfflinePage } from "@/src/lib/offline/page-policy";
import {
	registerServiceWorker,
	removeOfflineSupport,
} from "@/src/lib/offline/register";
import {
	forgetSavedWarm,
	warmSavedItemsWhenIdle,
} from "@/src/lib/offline/saved-warm";
import { useOnline } from "@/src/lib/offline/use-online";

const UPDATE_TOAST_ID = "un-update-ready";
const CONNECTION_TOAST_ID = "un-connection";
const SYNC_TOAST_ID = "un-outbox-synced";
const NOT_SYNCED_TOAST_ID = "un-outbox-not-synced";
/** The session report, which may purge, goes first. */
const SYNC_DELAY_MS = 1500;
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
		registerServiceWorker(apiBase(), {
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
 * Tells the visitor what a replay of the outbox did. Returns the number of
 * changes that were synced.
 */
function showSyncResult(report: ReplayReport | null): number {
	if (!report) {
		return 0;
	}
	const synced = report.synced.length;
	if (synced > 0) {
		toast.success(
			synced === 1
				? "Synced 1 change to your saved items"
				: `Synced ${synced} changes to your saved items`,
			{ id: SYNC_TOAST_ID }
		);
	}
	const lost = describeNotSynced(report);
	if (lost) {
		toast.error(lost, { duration: 12_000, id: NOT_SYNCED_TOAST_ID });
	}
	return synced;
}

/**
 * For a signed-in visitor with a connection: sends the saves that were made
 * offline (on load and each time the connection is back), tells what was and
 * what was not synced, then asks the worker to keep the saved items ready.
 */
function useSavedSync(active: boolean) {
	const { data, error, isPending, isRefetching } = authClient.useSession();
	const userId = data?.user?.id ?? null;
	const settled = !(isPending || isRefetching || error);
	const online = useOnline();

	useEffect(
		() =>
			subscribeWorkerEvents((event) => {
				if (event.type === "un:purged") {
					forgetSavedWarm();
					notifyOutboxChanged();
				}
			}),
		[]
	);

	useEffect(() => {
		if (!(active && settled && online && userId)) {
			return;
		}
		let cancelled = false;
		let cancelWarm: () => void = () => undefined;
		const timer = window.setTimeout(() => {
			replayOutbox(userId)
				.then((report) => {
					// The result is told even when this effect ran again meanwhile.
					const synced = showSyncResult(report);
					if (!cancelled) {
						cancelWarm = warmSavedItemsWhenIdle(synced > 0);
					}
				})
				.catch(() => undefined);
		}, SYNC_DELAY_MS);
		return () => {
			cancelled = true;
			window.clearTimeout(timer);
			cancelWarm();
		};
	}, [active, settled, online, userId]);
}

/**
 * Keeps the public copy of the catalog on the device fresh, for search and
 * browse without a connection: at most once a day, not on data saver, fetched
 * without cookies. It is the same for every visitor and survives sign-out.
 */
function useCatalogRefresh(active: boolean) {
	const online = useOnline();

	useEffect(() => {
		if (!(active && online)) {
			return;
		}
		return refreshCatalogWhenIdle(process.env.NEXT_PUBLIC_SERVER_URL);
	}, [active, online]);
}

/**
 * Mounted once in app/providers.tsx. `enabled` is false when the kill switch
 * NEXT_PUBLIC_OFFLINE is "0".
 */
export function OfflineRuntime({ enabled }: { enabled: boolean }) {
	const active = useServiceWorker(enabled);
	useSessionReport(active);
	useConnectionNotices();
	useSavedSync(active);
	useCatalogRefresh(active);
	return null;
}
