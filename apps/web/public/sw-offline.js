/*
 * The offline worker's /offline page: its stored copy, and the page built in
 * this file for when there is none. Loaded by sw.js.
 */
(() => {
	const {
		CACHE_NAMES,
		COPY_READ_TIMEOUT_MS,
		OFFLINE_REFRESH_MS,
		OFFLINE_RETRY_MS,
		isFresh,
		OFFLINE_KEY,
		shared,
		noop,
		settleWithin,
		cachedAtOf,
		savePage,
	} = self.__un;

	let lastOfflineAttemptAt = 0;

	/**
	 * The /offline page is fetched without cookies, so the stored copy holds no
	 * visitor data. It lives in un-pages like every other page and is fetched
	 * again after each purge.
	 */
	async function precacheOffline() {
		lastOfflineAttemptAt = Date.now();
		const response = await fetch(OFFLINE_KEY, {
			credentials: "omit",
			cache: "no-store",
		});
		return savePage(OFFLINE_KEY, response, undefined, false);
	}

	function refreshOfflineSoon() {
		shared.offlineRefresh = shared.offlineRefresh
			.then(() => precacheOffline())
			.catch(noop);
		return shared.offlineRefresh;
	}

	async function readOfflineCopy() {
		const cache = await caches.open(CACHE_NAMES.pages);
		return cache.match(OFFLINE_KEY, { ignoreVary: true });
	}

	/** Retries the offline copy when it is missing or older than a day. */
	async function ensureOfflinePage() {
		if (Date.now() - lastOfflineAttemptAt < OFFLINE_RETRY_MS) {
			return false;
		}
		// The old copy stays until a new one is stored: it is all there is offline.
		const cached = await readOfflineCopy();
		if (cached && isFresh(cachedAtOf(cached), OFFLINE_REFRESH_MS, Date.now())) {
			return false;
		}
		return precacheOffline().catch(() => false);
	}

	const BUILT_IN_OFFLINE_HTML =
		'<!doctype html><html lang="en"><head><meta charset="utf-8">' +
		'<meta name="viewport" content="width=device-width, initial-scale=1">' +
		'<meta name="color-scheme" content="dark light">' +
		'<meta name="robots" content="noindex"><title>Offline | Update Night</title>' +
		"<style>body{font-family:system-ui,sans-serif;background:#0a0a0a;color:#fafafa;" +
		"display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0}" +
		"main{max-width:24rem;padding:1.5rem;text-align:center}a{color:inherit}" +
		"@media (prefers-color-scheme:light){body{background:#fff;color:#0a0a0a}}</style>" +
		"</head><body><main><h1>You're offline</h1>" +
		"<p>This page needs a connection. Connect to the internet and try again.</p>" +
		'<p><a href="">Retry</a> &middot; <a href="/offline">Saved pages</a></p>' +
		"</main></body></html>";

	/** A page built in this file. It comes from no cache. */
	function builtInOfflineResponse() {
		return new Response(BUILT_IN_OFFLINE_HTML, {
			status: 503,
			headers: {
				"content-type": "text/html; charset=utf-8",
				"cache-control": "no-store",
			},
		});
	}

	async function offlineFallback() {
		const read = await settleWithin(readOfflineCopy(), COPY_READ_TIMEOUT_MS);
		return read.value || builtInOfflineResponse();
	}

	Object.assign(self.__un, {
		precacheOffline,
		refreshOfflineSoon,
		ensureOfflinePage,
		builtInOfflineResponse,
		offlineFallback,
	});
})();
