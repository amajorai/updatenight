/*
 * The offline worker's answers: network first for pages and data, cache first
 * for build files. Loaded by sw.js.
 */
(() => {
	const {
		CACHE_NAMES,
		LIMITS,
		NETWORK_TIMEOUT_MS,
		CACHE_READ_TIMEOUT_MS,
		COPY_READ_TIMEOUT_MS,
		STATIC_TOUCH_AFTER_MS,
		isStorableResponse,
		pageKey,
		OFFLINE_KEY,
		shared,
		noop,
		settle,
		settleWithin,
		cachedAtOf,
		readCached,
		storeCopy,
		trimSoon,
		noteNetwork,
		canStoreDocument,
		canStoreRsc,
		savePage,
		saveRsc,
		saveData,
		evictClosed,
		ensureOfflinePage,
		builtInOfflineResponse,
		offlineFallback,
	} = self.__un;

	/** Null when the storage fails or is slow: a page never hangs on it. */
	async function soon(read, ms = CACHE_READ_TIMEOUT_MS) {
		return (await settleWithin(read, ms)).value || null;
	}

	function isAnswer(result) {
		return result.state === "ok" && result.value.response.status < 500;
	}

	/**
	 * Network first. `network` resolves to { response, copy }. Falls back to the
	 * cached copy when the network fails, answers 5xx or (with a limit) is slow.
	 * Returns null when neither the network nor the cache has an answer.
	 */
	async function networkFirst(network, readFallback, timeoutMs) {
		let result = timeoutMs
			? await settleWithin(network, timeoutMs)
			: await settle(network);
		if (isAnswer(result)) {
			noteNetwork(true);
			return result.value.response;
		}
		if (result.state === "error") {
			noteNetwork(false);
		}
		const copy = soon(readFallback(), COPY_READ_TIMEOUT_MS);
		if (result.state === "timeout") {
			// The copy or the late answer, whichever is there first.
			const late = settle(network);
			const early = await Promise.race([
				copy,
				late.then((answer) => (isAnswer(answer) ? null : copy)),
			]);
			if (early) {
				return early;
			}
			// No copy of this URL: a slow answer is still better than no page.
			result = await late;
			noteNetwork(result.state === "ok");
			if (isAnswer(result)) {
				return result.value.response;
			}
		}
		const cached = await copy;
		return cached || result.value?.response || null;
	}

	async function navigationResponse(event) {
		try {
			const preloaded = await event.preloadResponse;
			if (preloaded) {
				return preloaded;
			}
		} catch {
			// No preload answer: fetch as usual.
		}
		return fetch(event.request);
	}

	function withCopy(responsePromise, canStore) {
		return responsePromise.then((response) => ({
			response,
			copy: canStore(response) ? response.clone() : null,
		}));
	}

	/** /offline itself: the network when there is one, else the stored copy. */
	async function handleOfflineRoute(event) {
		const answer = await settle(navigationResponse(event));
		event.waitUntil(ensureOfflinePage().catch(noop));
		if (answer.state === "ok" && answer.value.status < 500) {
			noteNetwork(true);
			return answer.value;
		}
		if (answer.state === "error") {
			noteNetwork(false);
		}
		return offlineFallback();
	}

	async function handleNavigate(event, url) {
		const key = pageKey(url);
		if (key === OFFLINE_KEY) {
			// The stored copy of /offline is the cookie-less one, never this answer.
			return handleOfflineRoute(event);
		}
		const epoch = shared.userEpoch;
		const network = withCopy(navigationResponse(event), canStoreDocument);
		event.waitUntil(
			network
				.then(({ response, copy }) =>
					copy
						? savePage(key, copy, epoch, false)
						: evictClosed(CACHE_NAMES.pages, key, response)
				)
				.then(() => ensureOfflinePage())
				.catch(noop)
		);
		const response = await networkFirst(
			network,
			() => readCached(CACHE_NAMES.pages, key, LIMITS.documents.maxAgeMs),
			NETWORK_TIMEOUT_MS
		);
		return response || offlineFallback();
	}

	async function handleRsc(event, url) {
		const epoch = shared.userEpoch;
		const key = pageKey(url);
		// Without _rsc the key would be the key of the document: not stored.
		const keyed = url.searchParams.has("_rsc");
		const network = withCopy(fetch(event.request), canStoreRsc);
		if (keyed) {
			event.waitUntil(
				network
					.then(({ response, copy }) =>
						copy
							? saveRsc(key, copy, epoch)
							: evictClosed(CACHE_NAMES.pages, key, response)
					)
					.catch(noop)
			);
		}
		const response = await networkFirst(
			network,
			() =>
				keyed
					? readCached(CACHE_NAMES.pages, key, LIMITS.rsc.maxAgeMs)
					: Promise.resolve(null),
			0
		);
		if (!response) {
			// No copy: the fetch fails and the Next.js router falls back to a
			// browser navigation, which handleNavigate answers.
			throw new TypeError("offline");
		}
		return response;
	}

	async function handleData(event, url) {
		const epoch = shared.userEpoch;
		const key = pageKey(url);
		const network = withCopy(fetch(event.request), isStorableResponse);
		event.waitUntil(
			network
				.then(({ response, copy }) =>
					copy
						? saveData(key, copy, epoch)
						: evictClosed(CACHE_NAMES.data, key, response)
				)
				.catch(noop)
		);
		const response = await networkFirst(
			network,
			() => readCached(CACHE_NAMES.data, key, LIMITS.data.maxAgeMs),
			NETWORK_TIMEOUT_MS
		);
		if (!response) {
			throw new TypeError("offline");
		}
		return response;
	}

	/** The network answer; without a network, a copy that came late will do. */
	async function fetchAndStore(event, cacheName, key, read) {
		const result = await settle(fetch(event.request));
		const response = result.value || (await soon(read));
		if (!response) {
			throw result.error;
		}
		if (result.value && isStorableResponse(response)) {
			event.waitUntil(
				storeCopy(cacheName, key, response.clone())
					.then(() => trimSoon(cacheName))
					.catch(noop)
			);
		}
		return response;
	}

	/** Cache first, for content hashed build files. */
	async function handleStatic(event, url) {
		const key = pageKey(url);
		const read = readCached(CACHE_NAMES.static, key, LIMITS.static.maxAgeMs);
		const cached = await soon(read);
		if (!cached) {
			return fetchAndStore(event, CACHE_NAMES.static, key, read);
		}
		if (Date.now() - cachedAtOf(cached) > STATIC_TOUCH_AFTER_MS) {
			event.waitUntil(
				storeCopy(CACHE_NAMES.static, key, cached.clone()).catch(noop)
			);
		}
		return cached;
	}

	/** Stale while revalidate, for icons, the manifest and images. */
	async function handleRevalidate(event, url, cacheName, limits) {
		const key = pageKey(url);
		const read = readCached(cacheName, key, limits.maxAgeMs);
		const cached = await soon(read);
		const refresh = fetchAndStore(event, cacheName, key, read);
		event.waitUntil(refresh.catch(noop));
		return cached || refresh;
	}

	function respond(kind, event, url) {
		if (kind === "navigate") {
			return handleNavigate(event, url);
		}
		if (kind === "rsc") {
			return handleRsc(event, url);
		}
		if (kind === "data") {
			return handleData(event, url);
		}
		if (kind === "static") {
			return handleStatic(event, url);
		}
		if (kind === "asset") {
			return handleRevalidate(event, url, CACHE_NAMES.static, LIMITS.static);
		}
		return handleRevalidate(event, url, CACHE_NAMES.images, LIMITS.images);
	}

	/**
	 * A navigation to a never-cache page: the network answer as it is. Without a
	 * network the visitor gets the page built in this file, never a stored page.
	 */
	async function passNavigation(answer) {
		const result = await settle(answer);
		if (result.state === "ok") {
			return result.value;
		}
		noteNetwork(false);
		return builtInOfflineResponse();
	}

	Object.assign(self.__un, { navigationResponse, respond, passNavigation });
})();
