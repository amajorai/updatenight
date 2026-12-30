/*
 * The offline worker's access to its caches: read, store, trim, and the
 * messages to the pages. Loaded by sw.js.
 */
(() => {
	const {
		CACHE_NAMES,
		TRIM_INTERVAL_MS,
		NETWORK_REPORT_INTERVAL_MS,
		OFFLINE_PATH,
		HEADER_CACHED_AT,
		HEADER_TITLE,
		HEADER_SAVED,
		isNeverCache,
		parseApiOrigin,
		parseUrl,
		isStorableResponse,
		isStorablePage,
		isFresh,
		isRscKey,
		planTrim,
		extractTitle,
		extractAssetUrls,
	} = self.__un;

	const selfUrl = new URL(self.location.href);
	const config = {
		origin: selfUrl.origin,
		apiOrigin: parseApiOrigin(selfUrl.searchParams.get("api"), selfUrl.origin),
	};
	const OFFLINE_KEY = `${config.origin}${OFFLINE_PATH}`;

	/** What more than one part reads or changes. */
	const shared = {
		/**
		 * Raised at once by every purge request. A response that was requested
		 * before a purge is never stored after it, so content of the earlier user
		 * cannot come back.
		 */
		userEpoch: 0,
		/** Purges and session reports run one after the other, never behind a warm-up. */
		controlQueue: Promise.resolve(),
		/** The fetch of a fresh /offline copy that follows a purge. */
		offlineRefresh: Promise.resolve(),
		lastNetworkOk: true,
	};
	const lastTrimAt = {};
	let lastNetworkReportAt = 0;

	function noop() {
		// Used to ignore the result of background work.
	}

	function enqueue(task) {
		const run = shared.controlQueue.then(task, task);
		shared.controlQueue = run.catch(noop);
		return run;
	}

	function delay(ms) {
		return new Promise((resolve) => {
			setTimeout(resolve, ms);
		});
	}

	function settle(promise) {
		return promise.then(
			(value) => ({ state: "ok", value }),
			(error) => ({ state: "error", error })
		);
	}

	function settleWithin(promise, ms) {
		return Promise.race([
			settle(promise),
			delay(ms).then(() => ({ state: "timeout" })),
		]);
	}

	// ---------------------------------------------------------------------------
	// Cache access
	// ---------------------------------------------------------------------------

	function cachedAtOf(response) {
		return Number(response?.headers.get(HEADER_CACHED_AT)) || 0;
	}

	async function readCached(cacheName, key, maxAgeMs) {
		const cache = await caches.open(cacheName);
		const hit = await cache.match(key, { ignoreVary: true });
		if (!hit) {
			return null;
		}
		if (!isFresh(cachedAtOf(hit), maxAgeMs, Date.now())) {
			await cache.delete(key);
			return null;
		}
		return hit;
	}

	/**
	 * Stores a copy with the time it was stored. `epoch` is the user epoch at the
	 * time of the request: pass it for every user scoped cache. The epoch is
	 * checked before and after the write, so a copy that races with a purge is
	 * taken out again.
	 */
	async function storeCopy(cacheName, key, response, extraHeaders, epoch) {
		const headers = new Headers(response.headers);
		headers.delete("vary");
		headers.delete("content-encoding");
		headers.delete("content-length");
		headers.delete("set-cookie");
		headers.set(HEADER_CACHED_AT, String(Date.now()));
		for (const [name, value] of Object.entries(extraHeaders || {})) {
			headers.set(name, value);
		}
		const scoped = epoch !== undefined;
		try {
			const body = await response.arrayBuffer();
			const cache = await caches.open(cacheName);
			if (scoped && epoch !== shared.userEpoch) {
				return false;
			}
			await cache.put(key, new Response(body, { status: 200, headers }));
			if (scoped && epoch !== shared.userEpoch) {
				await cache.delete(key);
				return false;
			}
			return true;
		} catch {
			// Storage full or the body failed to read: the page still works online.
			return false;
		}
	}

	async function deleteCached(cacheName, key) {
		const cache = await caches.open(cacheName);
		return cache.delete(key);
	}

	async function trimCache(cacheName) {
		const cache = await caches.open(cacheName);
		const requests = await cache.keys();
		const entries = await Promise.all(
			requests.map(async (request) => {
				const hit = await cache.match(request, { ignoreVary: true });
				return {
					key: request.url,
					cachedAt: cachedAtOf(hit),
					saved: hit?.headers.get(HEADER_SAVED) === "1",
				};
			})
		);
		const doomed = planTrim(cacheName, entries, Date.now());
		await Promise.all(doomed.map((key) => cache.delete(key)));
		return doomed.length;
	}

	function trimSoon(cacheName) {
		const now = Date.now();
		if (now - (lastTrimAt[cacheName] || 0) < TRIM_INTERVAL_MS) {
			return Promise.resolve(0);
		}
		lastTrimAt[cacheName] = now;
		return trimCache(cacheName).catch(() => 0);
	}

	async function readMeta(name) {
		const cache = await caches.open(CACHE_NAMES.meta);
		const hit = await cache.match(`${config.origin}/__un/meta/${name}`);
		return hit ? await hit.text() : null;
	}

	async function writeMeta(name, value) {
		const cache = await caches.open(CACHE_NAMES.meta);
		const key = `${config.origin}/__un/meta/${name}`;
		if (value === null) {
			await cache.delete(key);
			return;
		}
		await cache.put(key, new Response(value));
	}

	// ---------------------------------------------------------------------------
	// Messages to the pages
	// ---------------------------------------------------------------------------

	async function broadcast(message) {
		const clients = await self.clients.matchAll({
			type: "window",
			includeUncontrolled: true,
		});
		for (const client of clients) {
			client.postMessage(message);
		}
	}

	/** Tells the pages when requests start to fail and when they work again. */
	function noteNetwork(ok) {
		const now = Date.now();
		const changed = ok !== shared.lastNetworkOk;
		shared.lastNetworkOk = ok;
		if (
			!changed &&
			(ok || now - lastNetworkReportAt < NETWORK_REPORT_INTERVAL_MS)
		) {
			return;
		}
		lastNetworkReportAt = now;
		broadcast({ type: "un:network", ok }).catch(noop);
	}

	// ---------------------------------------------------------------------------
	// Storing pages and data
	// ---------------------------------------------------------------------------

	async function cacheAsset(url) {
		const cache = await caches.open(CACHE_NAMES.static);
		if (await cache.match(url, { ignoreVary: true })) {
			return false;
		}
		const response = await fetch(url, { credentials: "same-origin" });
		if (!isStorableResponse(response)) {
			return false;
		}
		return storeCopy(CACHE_NAMES.static, url, response);
	}

	async function cacheAssets(urls) {
		const results = await Promise.all(
			urls.map((url) => cacheAsset(url).catch(() => false))
		);
		return results.filter(Boolean).length;
	}

	function isHtml(response) {
		return (response.headers.get("content-type") || "").includes("text/html");
	}

	function isRscPayload(response) {
		return (response.headers.get("content-type") || "").includes(
			"text/x-component"
		);
	}

	/** A key of un-pages: this origin and not on the never-cache list. */
	function isOwnPageKey(key) {
		const url = parseUrl(key);
		return Boolean(url && url.origin === config.origin && !isNeverCache(url));
	}

	function canStoreDocument(response) {
		return isStorablePage(response) && isHtml(response);
	}

	function canStoreRsc(response) {
		return isStorablePage(response) && isRscPayload(response);
	}

	/** A page that was stored as a saved entry keeps that mark when it is refreshed. */
	async function hasSavedMark(key) {
		const cache = await caches.open(CACHE_NAMES.pages);
		const hit = await cache.match(key, { ignoreVary: true });
		return hit?.headers.get(HEADER_SAVED) === "1";
	}

	/**
	 * Stores a document in un-pages together with the build files it needs.
	 * `epoch` is undefined only for the cookie-less copy of /offline.
	 */
	async function savePage(key, response, epoch, saved) {
		if (!(canStoreDocument(response) && isOwnPageKey(key))) {
			return false;
		}
		const html = await response.clone().text();
		await cacheAssets(extractAssetUrls(html, config.origin));
		const extra = { [HEADER_TITLE]: encodeURIComponent(extractTitle(html)) };
		if (saved || (await hasSavedMark(key))) {
			extra[HEADER_SAVED] = "1";
		}
		const stored = await storeCopy(
			CACHE_NAMES.pages,
			key,
			response,
			extra,
			epoch
		);
		if (stored) {
			await trimSoon(CACHE_NAMES.pages);
		}
		return stored;
	}

	async function saveRsc(key, response, epoch) {
		if (!(canStoreRsc(response) && isOwnPageKey(key) && isRscKey(key))) {
			return false;
		}
		const stored = await storeCopy(
			CACHE_NAMES.pages,
			key,
			response,
			null,
			epoch
		);
		if (stored) {
			await trimSoon(CACHE_NAMES.pages);
		}
		return stored;
	}

	async function saveData(key, response, epoch) {
		if (!isStorableResponse(response)) {
			return false;
		}
		const stored = await storeCopy(
			CACHE_NAMES.data,
			key,
			response,
			null,
			epoch
		);
		if (stored) {
			await trimSoon(CACHE_NAMES.data);
		}
		return stored;
	}

	/**
	 * The network gave a final answer that may not be stored (a redirect, a 404,
	 * a page that lost its marker): an older copy of that URL is taken out.
	 * A 5xx answer keeps the copy, it is what the visitor gets instead.
	 */
	function evictClosed(cacheName, key, response) {
		if (response.status >= 500) {
			return Promise.resolve(false);
		}
		return deleteCached(cacheName, key).catch(() => false);
	}

	Object.assign(self.__un, {
		config,
		OFFLINE_KEY,
		shared,
		noop,
		enqueue,
		settle,
		settleWithin,
		cachedAtOf,
		readCached,
		storeCopy,
		trimCache,
		trimSoon,
		readMeta,
		writeMeta,
		broadcast,
		noteNetwork,
		cacheAsset,
		canStoreDocument,
		canStoreRsc,
		savePage,
		saveRsc,
		saveData,
		evictClosed,
	});
})();
