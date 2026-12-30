/*
 * The offline worker's rules: which request may be kept, for how long, and
 * what is trimmed. Pure functions. Loaded by sw.js. Change a rule here only
 * together with its test (src/lib/offline).
 */
(() => {
	const {
		CACHE_PREFIX,
		CACHE_NAMES,
		CURRENT_CACHES,
		LIMITS,
		WARM_LIMITS,
		MAX_ASSETS_PER_DOCUMENT,
		OFFLINE_PATH,
		HEADER_OFFLINE_ALLOWED,
		NEVER_CACHE_PATHS,
		NEVER_CACHE_QUERY_WORDS,
		AUTH_PATH,
		AUTH_PURGE_PATHS,
		DATA_PATHS,
		PUBLIC_ASSET_PATHS,
		IMAGE_PATH_PATTERN,
		FONT_PATH_PATTERN,
		REPEATED_SLASH_PATTERN,
		TRAILING_SLASH_PATTERN,
		UNSAFE_PATH_PATTERN,
		TITLE_PATTERN,
		ASSET_URL_PATTERN,
		LOOPBACK_HOSTS,
		HTML_ENTITIES,
		HTML_ENTITY_PATTERN,
	} = self.__un;

	/** Lower case, percent-decoded path with single slashes and no trailing slash. */
	function normalizePath(pathname) {
		let path = pathname;
		try {
			path = decodeURIComponent(pathname);
		} catch {
			// Keep the raw path when it is not valid percent-encoding.
		}
		path = path.toLowerCase().replace(REPEATED_SLASH_PATTERN, "/");
		if (path.length > 1) {
			path = path.replace(TRAILING_SLASH_PATTERN, "");
		}
		return path || "/";
	}

	function pathMatches(path, prefix) {
		return path === prefix || path.startsWith(`${prefix}/`);
	}

	function matchesAnyPath(pathname, prefixes) {
		const path = normalizePath(pathname);
		return prefixes.some((prefix) => pathMatches(path, prefix));
	}

	/** A path the rules cannot judge safely is treated as never cached. */
	function isUnsafePath(pathname) {
		return UNSAFE_PATH_PATTERN.test(normalizePath(pathname));
	}

	function hasSensitiveQuery(url) {
		for (const name of url.searchParams.keys()) {
			const lower = name.toLowerCase();
			if (NEVER_CACHE_QUERY_WORDS.some((word) => lower.includes(word))) {
				return true;
			}
		}
		return false;
	}

	/** True when this URL must never be stored and never be answered from a cache. */
	function isNeverCache(url) {
		return (
			matchesAnyPath(url.pathname, NEVER_CACHE_PATHS) ||
			isUnsafePath(url.pathname) ||
			hasSensitiveQuery(url)
		);
	}

	/**
	 * True when a passing request may change who is signed in: one of the listed
	 * auth routes with any method, or any auth request that is not a GET.
	 */
	function isAuthPurgeTrigger(url, method) {
		if (matchesAnyPath(url.pathname, AUTH_PURGE_PATHS)) {
			return true;
		}
		return (
			typeof method === "string" &&
			method !== "GET" &&
			method !== "HEAD" &&
			method !== "OPTIONS" &&
			matchesAnyPath(url.pathname, [AUTH_PATH])
		);
	}

	function isDataPath(pathname) {
		return matchesAnyPath(pathname, DATA_PATHS);
	}

	/**
	 * The API origin comes from the registration URL (/sw.js?api=<origin>).
	 * It must be a bare origin: https, or http on this computer.
	 * Returns null when it is not valid, which switches API caching off.
	 */
	function parseApiOrigin(value, selfOrigin) {
		if (!value) {
			return selfOrigin;
		}
		let url;
		try {
			url = new URL(value);
		} catch {
			return null;
		}
		if (url.origin !== value || url.username || url.password) {
			return null;
		}
		if (url.protocol === "https:") {
			return url.origin;
		}
		if (url.protocol === "http:" && LOOPBACK_HOSTS.includes(url.hostname)) {
			return url.origin;
		}
		return null;
	}

	function parseUrl(value) {
		try {
			return new URL(value);
		} catch {
			return null;
		}
	}

	function classifySameOrigin(info, url) {
		if (info.mode === "navigate") {
			return "navigate";
		}
		if (info.rsc || url.searchParams.has("_rsc")) {
			return "rsc";
		}
		const path = url.pathname;
		if (path.startsWith("/_next/static/")) {
			return "static";
		}
		if (
			PUBLIC_ASSET_PATHS.includes(path) ||
			info.destination === "font" ||
			info.destination === "manifest" ||
			FONT_PATH_PATTERN.test(path)
		) {
			return "asset";
		}
		if (
			path === "/_next/image" ||
			info.destination === "image" ||
			IMAGE_PATH_PATTERN.test(path)
		) {
			return "image";
		}
		return "bypass";
	}

	/**
	 * Sorts a request into one handler.
	 * info: { method, url, mode, destination, rsc, range }
	 * config: { origin, apiOrigin }
	 * Returns "bypass" (network untouched), "navigate", "rsc", "data", "static",
	 * "asset" or "image".
	 */
	function classifyRequest(info, config) {
		if (info.method !== "GET" || info.range) {
			return "bypass";
		}
		const url = parseUrl(info.url);
		if (!url || (url.protocol !== "http:" && url.protocol !== "https:")) {
			return "bypass";
		}
		if (isNeverCache(url)) {
			return "bypass";
		}
		if (
			config.apiOrigin &&
			url.origin === config.apiOrigin &&
			isDataPath(url.pathname)
		) {
			return "data";
		}
		if (url.origin !== config.origin) {
			return "bypass";
		}
		return classifySameOrigin(info, url);
	}

	function isUsableResponse(response) {
		if (!response || response.status !== 200 || response.redirected) {
			return false;
		}
		return !(
			response.type === "opaque" ||
			response.type === "opaqueredirect" ||
			response.type === "error"
		);
	}

	/**
	 * The rule for API data and the public caches: status 200, not opaque, not
	 * redirected, and no "no-store" or "private" in Cache-Control. No marker
	 * opens this rule.
	 */
	function isStorableResponse(response) {
		if (!isUsableResponse(response)) {
			return false;
		}
		const cacheControl = (
			response.headers.get("cache-control") || ""
		).toLowerCase();
		return !(
			cacheControl.includes("no-store") || cacheControl.includes("private")
		);
	}

	/**
	 * The rule for documents and RSC payloads. Next.js sends "private, no-store"
	 * on every page of this app, so a page is stored only when the app server
	 * marked it with X-UN-Offline (a fail closed allow list in
	 * src/lib/offline/page-policy.ts), only when it is a same-origin answer
	 * ("basic"; "default" is a response built in this file), and only in un-pages.
	 */
	function isStorablePage(response) {
		if (!isUsableResponse(response)) {
			return false;
		}
		if (response.type !== "basic" && response.type !== "default") {
			return false;
		}
		return response.headers.get(HEADER_OFFLINE_ALLOWED) === "1";
	}

	function isFresh(cachedAt, maxAgeMs, now) {
		return cachedAt > 0 && now - cachedAt <= maxAgeMs;
	}

	/**
	 * Picks the cache keys to delete: everything older than the age limit, then
	 * the oldest entries above the count limit.
	 * entries: [{ key, cachedAt }]
	 */
	function selectForTrim(entries, limits, now) {
		const doomed = [];
		const kept = [];
		for (const entry of entries) {
			if (isFresh(entry.cachedAt, limits.maxAgeMs, now)) {
				kept.push(entry);
			} else {
				doomed.push(entry.key);
			}
		}
		kept.sort((a, b) => b.cachedAt - a.cachedAt);
		for (const entry of kept.slice(limits.maxEntries)) {
			doomed.push(entry.key);
		}
		return doomed;
	}

	function isRscKey(key) {
		const url = parseUrl(key);
		return Boolean(url?.searchParams.has("_rsc"));
	}

	/** The copy of /offline is never trimmed: it is all there is without a page. */
	function isOfflineKey(key) {
		const url = parseUrl(key);
		return Boolean(url && url.pathname === OFFLINE_PATH && url.search === "");
	}

	/**
	 * The trim groups of one cache, each with its own limits.
	 * entries: [{ key, cachedAt, saved }]
	 */
	function trimGroups(cacheName, entries) {
		if (cacheName === CACHE_NAMES.pages) {
			const rest = entries.filter((entry) => !isOfflineKey(entry.key));
			const documents = rest.filter((entry) => !isRscKey(entry.key));
			return [
				{
					limits: LIMITS.documents,
					entries: documents.filter((entry) => !entry.saved),
				},
				{
					limits: LIMITS.saved,
					entries: documents.filter((entry) => entry.saved),
				},
				{
					limits: LIMITS.rsc,
					entries: rest.filter((entry) => isRscKey(entry.key)),
				},
			];
		}
		if (cacheName === CACHE_NAMES.data) {
			return [{ limits: LIMITS.data, entries }];
		}
		if (cacheName === CACHE_NAMES.images) {
			return [{ limits: LIMITS.images, entries }];
		}
		if (cacheName === CACHE_NAMES.static) {
			return [{ limits: LIMITS.static, entries }];
		}
		return [];
	}

	function planTrim(cacheName, entries, now) {
		return trimGroups(cacheName, entries).flatMap((group) =>
			selectForTrim(group.entries, group.limits, now)
		);
	}

	/** Every un- cache that is not part of this version. */
	function obsoleteCacheNames(names) {
		return names.filter(
			(name) => name.startsWith(CACHE_PREFIX) && !CURRENT_CACHES.includes(name)
		);
	}

	/** Cache key of a document: the URL without its fragment. */
	function pageKey(url) {
		return `${url.origin}${url.pathname}${url.search}`;
	}

	function extractTitle(html) {
		const match = TITLE_PATTERN.exec(html);
		if (!match) {
			return "";
		}
		return match[1]
			.replace(HTML_ENTITY_PATTERN, (entity) => HTML_ENTITIES[entity] || entity)
			.trim()
			.slice(0, 200);
	}

	/** The hashed build files a document needs, as absolute URLs. */
	function extractAssetUrls(html, origin) {
		const found = new Set();
		for (const match of html.matchAll(ASSET_URL_PATTERN)) {
			found.add(`${origin}${match[0]}`);
			if (found.size >= MAX_ASSETS_PER_DOCUMENT) {
				break;
			}
		}
		return [...found];
	}

	function isValidUserId(userId) {
		return (
			userId === null ||
			(typeof userId === "string" && userId.length > 0 && userId.length <= 200)
		);
	}

	/** Keeps at most the allowed number of warm-up items of each kind. */
	function limitWarmItems(items) {
		if (!Array.isArray(items)) {
			return [];
		}
		const counts = {};
		const kept = [];
		for (const item of items) {
			const kind = item && typeof item === "object" ? item.kind : null;
			const limit = typeof kind === "string" ? WARM_LIMITS[kind] : undefined;
			if (!limit || typeof item.url !== "string") {
				continue;
			}
			counts[kind] = (counts[kind] || 0) + 1;
			if (counts[kind] <= limit) {
				kept.push({ kind, url: item.url });
			}
		}
		return kept;
	}

	function describeRequest(request) {
		return {
			method: request.method,
			url: request.url,
			mode: request.mode,
			destination: request.destination,
			rsc: request.headers.get("rsc") === "1",
			range: request.headers.has("range"),
		};
	}

	Object.assign(self.__un, {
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
		isRscKey,
		planTrim,
		obsoleteCacheNames,
		pageKey,
		extractTitle,
		extractAssetUrls,
		isValidUserId,
		limitWarmItems,
		describeRequest,
	});
})();
