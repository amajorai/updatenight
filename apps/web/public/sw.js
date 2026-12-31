/*
 * Update Night service worker. Plain JavaScript, no build step. This file
 * holds the events; the work is in its parts, the sw-*.js files next to it.
 *
 * What it keeps on the device
 *   un-static  hashed build files, fonts, icons and the manifest (public)
 *   un-images  same-origin images (public)
 *   un-pages   HTML documents and RSC payloads (user scoped)
 *   un-data    API GET answers (user scoped)
 *   un-meta    only the SHA-256 hash of the signed-in user id
 *
 * The user scoped caches are purged whenever the signed-in user changes.
 * The decision code is made of pure functions so that `bun test` can load
 * these files with a fake `self` and a fake `caches` (see
 * src/lib/offline/sw-harness.ts).
 */

/**
 * The first 12 letters of the SHA-256 of all parts, in the order below. It is
 * in their addresses, so a change in a part changes this file too, and every
 * browser sees that there is a new worker. sw-parts.test.ts gives the new value.
 */
const PARTS = "f1bfd7c1a12b";

// A part that cannot be loaded stops the install: the worker before stays.
self.importScripts(
	`/sw-config.js?v=${PARTS}`,
	`/sw-rules.js?v=${PARTS}`,
	`/sw-store.js?v=${PARTS}`,
	`/sw-offline.js?v=${PARTS}`,
	`/sw-purge.js?v=${PARTS}`,
	`/sw-answers.js?v=${PARTS}`,
	`/sw-warm.js?v=${PARTS}`
);

const {
	VERSION,
	CACHE_NAMES,
	CURRENT_CACHES,
	USER_CACHES,
	USER_DATABASES,
	LIMITS,
	WARM_LIMITS,
	NEVER_CACHE_PATHS,
	NEVER_CACHE_QUERY_WORDS,
	AUTH_PURGE_PATHS,
	DATA_PATHS,
	normalizePath,
	isNeverCache,
	isAuthPurgeTrigger,
	isDataPath,
	parseApiOrigin,
	parseUrl,
	classifyRequest,
	isStorableResponse,
	isStorablePage,
	isFresh,
	selectForTrim,
	planTrim,
	obsoleteCacheNames,
	pageKey,
	extractTitle,
	extractAssetUrls,
	isValidUserId,
	limitWarmItems,
	describeRequest,
	config,
	shared,
	noop,
	enqueue,
	trimCache,
	precacheOffline,
	ensureOfflinePage,
	requestPurge,
	hashUserId,
	applySession,
	purgeAroundAuth,
	navigationResponse,
	respond,
	passNavigation,
	warm,
	requestWarm,
} = self.__un;

self.addEventListener("install", (event) => {
	// A failed fetch of /offline must not fail the install: it is retried later.
	// No skipWaiting here: an update waits until the visitor presses Reload.
	event.waitUntil(precacheOffline().catch(noop));
});

async function activate() {
	const names = await caches.keys();
	await Promise.all(
		obsoleteCacheNames(names).map((name) => caches.delete(name))
	);
	if (self.registration.navigationPreload) {
		await self.registration.navigationPreload.enable().catch(noop);
	}
	// A first install takes the open page, so the first visit fills the cache.
	await self.clients.claim();
	await ensureOfflinePage();
}

self.addEventListener("activate", (event) => {
	event.waitUntil(activate().catch(noop));
});

self.addEventListener("fetch", (event) => {
	const request = event.request;
	if (request.cache === "only-if-cached" && request.mode !== "same-origin") {
		return;
	}
	const info = describeRequest(request);
	const url = parseUrl(info.url);
	if (!url) {
		return;
	}
	// A GET navigation may have a preload request under way. It is used for
	// the answer, so that the server never sees the same navigation twice.
	const navigation = info.method === "GET" && info.mode === "navigate";
	if (isAuthPurgeTrigger(url, info.method)) {
		// Passed to the network as it is and never stored. The worker only
		// watches it to purge before and after.
		const answer = navigation ? navigationResponse(event) : fetch(request);
		event.respondWith(navigation ? passNavigation(answer) : answer);
		event.waitUntil(
			purgeAroundAuth(answer)
				.then(() => shared.offlineRefresh)
				.catch(noop)
		);
		return;
	}
	const kind = classifyRequest(info, config);
	if (kind === "bypass") {
		if (navigation) {
			event.respondWith(passNavigation(navigationResponse(event)));
		}
		return;
	}
	event.respondWith(respond(kind, event, url));
});
function handleMessage(data) {
	if (data.type === "un:purge-user") {
		return requestPurge("message");
	}
	if (data.type === "un:session") {
		return enqueue(() => applySession(data.userId));
	}
	if (data.type === "un:warm") {
		return requestWarm(data.items);
	}
	if (data.type === "un:status") {
		// networkOk: what the last network first request came to. A page that
		// was loaded after requests began to fail asks for it on start.
		return Promise.resolve({
			version: VERSION,
			caches: CURRENT_CACHES,
			networkOk: shared.lastNetworkOk,
		});
	}
	return null;
}
self.addEventListener("message", (event) => {
	const data = event.data;
	if (!data || typeof data.type !== "string") {
		return;
	}
	if (event.origin && event.origin !== config.origin) {
		return;
	}
	if (data.type === "un:skip-waiting") {
		self.skipWaiting();
		return;
	}
	const work = handleMessage(data);
	if (!work) {
		return;
	}
	const port = event.ports?.[0];
	event.waitUntil(
		work
			.then(
				(result) => port?.postMessage({ ok: true, result }),
				() => port?.postMessage({ ok: false })
			)
			.then(() => shared.offlineRefresh)
	);
});
// Read by the unit tests only.
self.__unServiceWorker = {
	VERSION,
	CACHE_NAMES,
	CURRENT_CACHES,
	USER_CACHES,
	USER_DATABASES,
	LIMITS,
	WARM_LIMITS,
	NEVER_CACHE_PATHS,
	NEVER_CACHE_QUERY_WORDS,
	AUTH_PURGE_PATHS,
	DATA_PATHS,
	config,
	normalizePath,
	isNeverCache,
	isAuthPurgeTrigger,
	isDataPath,
	parseApiOrigin,
	classifyRequest,
	isStorableResponse,
	isStorablePage,
	isFresh,
	selectForTrim,
	planTrim,
	obsoleteCacheNames,
	pageKey,
	extractTitle,
	extractAssetUrls,
	isValidUserId,
	limitWarmItems,
	hashUserId,
	applySession,
	requestPurge,
	trimCache,
	warm,
	getUserEpoch: () => shared.userEpoch,
};
try {
	self.importScripts?.("/sw-push.js"); // Alerts: public/sw-push.js
} catch {
	// A failed load must not stop the offline worker; it installs without alerts.
}
