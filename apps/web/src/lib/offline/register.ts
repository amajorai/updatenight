import {
	CACHE_PREFIX,
	CATALOG_DATABASE,
	OUTBOX_DATABASE,
	serviceWorkerUrl,
} from "./config";

const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000;

export interface RegistrationHandlers {
	/**
	 * A new version is installed and waits. Call `apply` when the visitor
	 * agrees: the new worker takes over and this tab reloads once.
	 */
	onUpdateReady: (apply: () => void) => void;
}

/** Cache names of this app, for the kill switch. */
export function ownCacheNames(names: readonly string[]): string[] {
	return names.filter((name) => name.startsWith(CACHE_PREFIX));
}

/**
 * Without a worker nothing purges the save outbox, so the switch does it. The
 * catalog copy goes too: the switch leaves nothing of this app on the device.
 */
function deleteDatabases(): void {
	try {
		if (typeof indexedDB !== "undefined") {
			indexedDB.deleteDatabase(OUTBOX_DATABASE);
			indexedDB.deleteDatabase(CATALOG_DATABASE);
		}
	} catch {
		// No storage: nothing to delete.
	}
}

/**
 * The kill switch: unregisters every service worker of this origin, deletes
 * every cache whose name starts with "un-", the save outbox and the catalog
 * copy. Never rejects.
 */
export async function removeOfflineSupport(): Promise<void> {
	try {
		if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
			const registrations = await navigator.serviceWorker.getRegistrations();
			await Promise.all(
				registrations.map((registration) => registration.unregister())
			);
		}
		if (typeof caches !== "undefined") {
			const names = await caches.keys();
			await Promise.all(
				ownCacheNames(names).map((name) => caches.delete(name))
			);
		}
		deleteDatabases();
	} catch {
		// Nothing more to do: the next page load tries again.
	}
}

function watchForUpdates(
	registration: ServiceWorkerRegistration,
	handlers: RegistrationHandlers
): void {
	let reloadAsked = false;
	let reloaded = false;

	const offer = (worker: ServiceWorker) => {
		handlers.onUpdateReady(() => {
			reloadAsked = true;
			worker.postMessage({ type: "un:skip-waiting" });
		});
	};

	// An update is a new worker that waits while an older one controls the page.
	// Without an older one it is the first install: Safari can tell the page of
	// its new controller before it tells that the worker is installed.
	if (
		registration.waiting &&
		registration.active &&
		navigator.serviceWorker.controller
	) {
		offer(registration.waiting);
	}
	registration.addEventListener("updatefound", () => {
		const installing = registration.installing;
		if (!(installing && registration.active)) {
			return;
		}
		installing.addEventListener("statechange", () => {
			if (
				installing.state === "installed" &&
				navigator.serviceWorker.controller
			) {
				offer(installing);
			}
		});
	});
	navigator.serviceWorker.addEventListener("controllerchange", () => {
		// A first install also changes the controller: no reload then.
		if (reloadAsked && !reloaded) {
			reloaded = true;
			window.location.reload();
		}
	});

	let lastCheck = Date.now();
	document.addEventListener("visibilitychange", () => {
		if (
			document.visibilityState === "visible" &&
			navigator.onLine &&
			Date.now() - lastCheck > UPDATE_CHECK_INTERVAL_MS
		) {
			lastCheck = Date.now();
			registration.update().catch(() => undefined);
		}
	});
}

/**
 * Registers public/sw.js for the whole origin. `apiUrl` is the API host
 * (NEXT_PUBLIC_SERVER_URL): its origin travels in the registration URL.
 * Resolves to null when the registration fails.
 */
export async function registerServiceWorker(
	apiUrl: string | undefined,
	handlers: RegistrationHandlers
): Promise<ServiceWorkerRegistration | null> {
	try {
		const registration = await navigator.serviceWorker.register(
			serviceWorkerUrl(apiUrl),
			{ scope: "/", updateViaCache: "none" }
		);
		watchForUpdates(registration, handlers);
		return registration;
	} catch {
		return null;
	}
}
