/*
 * Update Night service worker. Plain JavaScript, no imports, no build step.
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
 * this file with a fake `self` and a fake `caches` (see
 * src/lib/offline/sw.test.ts). Change a rule here only together with its test.
 */

const VERSION = "v1";

const CACHE_PREFIX = "un-";
const CACHE_NAMES = {
	static: `${CACHE_PREFIX}static-${VERSION}`,
	images: `${CACHE_PREFIX}images-${VERSION}`,
	pages: `${CACHE_PREFIX}pages-${VERSION}`,
	data: `${CACHE_PREFIX}data-${VERSION}`,
	meta: `${CACHE_PREFIX}meta-${VERSION}`,
};
const CURRENT_CACHES = Object.values(CACHE_NAMES);

/** Caches that may hold content rendered for one visitor. */
const USER_CACHES = [CACHE_NAMES.pages, CACHE_NAMES.data];
/** IndexedDB databases bound to one visitor (the save outbox). */
const USER_DATABASES = ["un-outbox"];

const DAY_MS = 86_400_000;
const LIMITS = {
	static: { maxEntries: 600, maxAgeMs: 90 * DAY_MS },
	images: { maxEntries: 300, maxAgeMs: 30 * DAY_MS },
	documents: { maxEntries: 80, maxAgeMs: 7 * DAY_MS },
	saved: { maxEntries: 200, maxAgeMs: 7 * DAY_MS },
	rsc: { maxEntries: 300, maxAgeMs: 7 * DAY_MS },
	data: { maxEntries: 300, maxAgeMs: 7 * DAY_MS },
};

const NETWORK_TIMEOUT_MS = 4000;
const CACHE_READ_TIMEOUT_MS = 1000;
const TRIM_INTERVAL_MS = 60_000;
const OFFLINE_REFRESH_MS = DAY_MS;
const OFFLINE_RETRY_MS = 60_000;
const NETWORK_REPORT_INTERVAL_MS = 5000;
/** A build file that is still in use gets a new time stamp once a week. */
const STATIC_TOUCH_AFTER_MS = 7 * DAY_MS;
/** A saved entry page that was stored less than a day ago is not fetched again. */
const WARM_FRESH_MS = DAY_MS;
const WARM_PARALLEL = 4;
/** How many items of each kind one warm-up request may hold. */
const WARM_LIMITS = { saved: 200, page: 10, data: 20, asset: 150 };
const MAX_ASSETS_PER_DOCUMENT = 80;
const DATABASE_DELETE_TIMEOUT_MS = 4000;

const OFFLINE_PATH = "/offline";
const HEADER_CACHED_AT = "x-un-cached-at";
const HEADER_TITLE = "x-un-title";
const HEADER_SAVED = "x-un-saved";
// Set by proxy.ts on the page sections that may be kept on a device. Read
// from the response only: a request can never set it.
const HEADER_OFFLINE_ALLOWED = "x-un-offline";

/**
 * Never cached and never answered from a cache, on any origin. Matched on
 * whole path segments: "/admin" covers "/admin" and "/admin/users" but not
 * "/administrators".
 */
const NEVER_CACHE_PATHS = [
	// Sign-in, session, sign-out.
	"/api/auth",
	// Private pages.
	"/admin",
	"/account",
	"/messages",
	"/settings",
	"/dashboard",
	"/org",
	"/device",
	"/success",
	"/dev",
	"/ai",
	// The API routes behind them.
	"/api/admin",
	"/api/billing",
	"/api/checkout",
	"/api/chat",
	"/api/keys",
	"/api/messages",
	"/api/org",
	"/api/organizations",
	"/api/profile",
	"/api/sponsorships",
	"/api/tool-requests",
	"/api/cron",
	"/api/ingest",
];

/** A query parameter whose name holds one of these words is never cached. */
const NEVER_CACHE_QUERY_WORDS = ["token", "code", "state"];

const AUTH_PATH = "/api/auth";
/**
 * Seeing one of these requests pass (any method) purges the user caches.
 * Every auth request that is not a GET purges as well (see isAuthPurgeTrigger).
 */
const AUTH_PURGE_PATHS = [
	"/api/auth/sign-out",
	"/api/auth/sign-in",
	"/api/auth/sign-up",
	"/api/auth/callback",
	"/api/auth/oauth2/callback",
	"/api/auth/verify-email",
	"/api/auth/magic-link",
	"/api/auth/delete-user",
];

/**
 * The only API GET routes whose answers are kept (in un-data). The offline
 * index of the catalog (/api/catalog/offline-index) is not on this list: the
 * page keeps it in IndexedDB (un-catalog), and a second copy in a user cache
 * would only be purged with every sign-in.
 */
const DATA_PATHS = ["/api/entries", "/api/news", "/api/brands", "/api/library"];

/** Files of /public that are not content hashed: stale while revalidate. */
const PUBLIC_ASSET_PATHS = [
	"/favicon.ico",
	"/favicon.svg",
	"/favicon-96x96.png",
	"/apple-touch-icon.png",
	"/web-app-manifest-192x192.png",
	"/web-app-manifest-512x512.png",
	"/site.webmanifest",
	"/logo.svg",
];

const IMAGE_PATH_PATTERN = /\.(?:png|jpe?g|gif|webp|avif|svg|ico)$/;
const FONT_PATH_PATTERN = /\.(?:woff2?|ttf|otf)$/;
const REPEATED_SLASH_PATTERN = /\/{2,}/g;
const TRAILING_SLASH_PATTERN = /\/+$/;
/** Dot segments, backslashes, control characters or a second layer of encoding. */
const UNSAFE_PATH_PATTERN = /(?:^|\/)\.{1,2}(?:\/|$)|\\|%[0-9a-f]{2}|\p{Cc}/iu;
const TITLE_PATTERN = /<title[^>]*>([^<]*)<\/title>/i;
const ASSET_URL_PATTERN =
	/\/_next\/static\/[A-Za-z0-9_\-./~%@[\]()!+,=]+\.(?:js|css|woff2?|ttf|otf)/g;
const LOOPBACK_HOSTS = ["localhost", "127.0.0.1", "[::1]"];
const HTML_ENTITIES = {
	"&amp;": "&",
	"&lt;": "<",
	"&gt;": ">",
	"&quot;": '"',
	"&#x27;": "'",
	"&#39;": "'",
};
const HTML_ENTITY_PATTERN = /&(?:amp|lt|gt|quot|#x27|#39);/g;

// ---------------------------------------------------------------------------
// Pure decision functions
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

const selfUrl = new URL(self.location.href);
const config = {
	origin: selfUrl.origin,
	apiOrigin: parseApiOrigin(selfUrl.searchParams.get("api"), selfUrl.origin),
};
const OFFLINE_KEY = `${config.origin}${OFFLINE_PATH}`;

/**
 * Raised at once by every purge request. A response that was requested
 * before a purge is never stored after it, so content of the earlier user
 * cannot come back.
 */
let userEpoch = 0;
/** Purges and session reports run one after the other, never behind a warm-up. */
let controlQueue = Promise.resolve();
/** Warm-up jobs run one after the other and stop when a purge is asked for. */
let warmQueue = Promise.resolve();
/** The fetch of a fresh /offline copy that follows a purge. */
let offlineRefresh = Promise.resolve();
const lastTrimAt = {};
let lastOfflineAttemptAt = 0;
let lastNetworkOk = true;
let lastNetworkReportAt = 0;

function noop() {
	// Used to ignore the result of background work.
}

function enqueue(task) {
	const run = controlQueue.then(task, task);
	controlQueue = run.catch(noop);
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
		if (scoped && epoch !== userEpoch) {
			return false;
		}
		await cache.put(key, new Response(body, { status: 200, headers }));
		if (scoped && epoch !== userEpoch) {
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
	const changed = ok !== lastNetworkOk;
	lastNetworkOk = ok;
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
	const stored = await storeCopy(CACHE_NAMES.pages, key, response, null, epoch);
	if (stored) {
		await trimSoon(CACHE_NAMES.pages);
	}
	return stored;
}

async function saveData(key, response, epoch) {
	if (!isStorableResponse(response)) {
		return false;
	}
	const stored = await storeCopy(CACHE_NAMES.data, key, response, null, epoch);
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
	offlineRefresh = offlineRefresh.then(() => precacheOffline()).catch(noop);
	return offlineRefresh;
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
	const cached = await readOfflineCopy();
	return cached || builtInOfflineResponse();
}

// ---------------------------------------------------------------------------
// Purge of everything bound to one visitor
// ---------------------------------------------------------------------------

function deleteDatabase(name) {
	return new Promise((resolve) => {
		if (typeof indexedDB === "undefined") {
			resolve(false);
			return;
		}
		const timer = setTimeout(() => resolve(false), DATABASE_DELETE_TIMEOUT_MS);
		const finish = (ok) => {
			clearTimeout(timer);
			resolve(ok);
		};
		try {
			const request = indexedDB.deleteDatabase(name);
			request.onsuccess = () => finish(true);
			request.onerror = () => finish(false);
		} catch {
			finish(false);
		}
	});
}

/**
 * Deletes un-pages, un-data, the stored user hash and the outbox. The pages
 * are told before the database is deleted, so they can close it.
 */
async function deleteUserData(reason) {
	userEpoch += 1;
	await Promise.all(USER_CACHES.map((name) => caches.delete(name)));
	await writeMeta("user", null);
	await broadcast({ type: "un:purged", reason });
	await Promise.all(USER_DATABASES.map((name) => deleteDatabase(name)));
	refreshOfflineSoon();
	return true;
}

/**
 * Asks for a purge. The epoch is raised here, at once, so that a running
 * warm-up stops and no answer that is under way is stored. The deletion
 * itself waits only for an earlier purge or session report.
 */
function requestPurge(reason) {
	userEpoch += 1;
	return enqueue(() => deleteUserData(reason));
}

async function hashUserId(userId) {
	if (userId === null) {
		return "signed-out";
	}
	const bytes = new TextEncoder().encode(`un-user:${userId}`);
	const digest = await crypto.subtle.digest("SHA-256", bytes);
	return [...new Uint8Array(digest)]
		.map((byte) => byte.toString(16).padStart(2, "0"))
		.join("");
}

/**
 * The page reports who is signed in. A different user than the stored one
 * (or no stored one) purges first. Only the hash of the id is kept.
 */
async function applySession(userId) {
	if (!isValidUserId(userId)) {
		return false;
	}
	const hash = await hashUserId(userId);
	const stored = await readMeta("user");
	if (stored === hash) {
		return false;
	}
	await deleteUserData("session");
	await writeMeta("user", hash);
	return true;
}

/**
 * An auth request passes: purge before it and again once it has answered,
 * whatever the answer is.
 */
async function purgeAroundAuth(answer) {
	await requestPurge("auth-request");
	await settle(answer);
	await requestPurge("auth-request");
}

// ---------------------------------------------------------------------------
// Strategies
// ---------------------------------------------------------------------------

/**
 * Network first. `network` resolves to { response, copy }. Falls back to the
 * cached copy when the network fails, answers 5xx or (with a limit) is slow.
 * Returns null when neither the network nor the cache has an answer.
 */
async function networkFirst(network, readFallback, timeoutMs) {
	const first = timeoutMs
		? await settleWithin(network, timeoutMs)
		: await settle(network);
	if (first.state === "ok" && first.value.response.status < 500) {
		noteNetwork(true);
		return first.value.response;
	}
	if (first.state === "error") {
		noteNetwork(false);
	}
	const cached = await readFallback();
	if (cached) {
		return cached;
	}
	if (first.state === "ok") {
		return first.value.response;
	}
	if (first.state === "timeout") {
		// No copy of this URL: a slow answer is still better than no page.
		const late = await settle(network);
		if (late.state === "ok") {
			noteNetwork(true);
			return late.value.response;
		}
		noteNetwork(false);
	}
	return null;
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
	const epoch = userEpoch;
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
	const epoch = userEpoch;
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
	const epoch = userEpoch;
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

/** Null when the storage fails or is slow: a page never hangs on it. */
async function soon(read) {
	return (await settleWithin(read, CACHE_READ_TIMEOUT_MS)).value || null;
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

// ---------------------------------------------------------------------------
// Warm-up asked for by the page (first visit, saved entries)
// ---------------------------------------------------------------------------

async function warmPage(key, epoch, saved) {
	if (saved) {
		const cached = await readCached(CACHE_NAMES.pages, key, WARM_FRESH_MS);
		if (cached?.headers.get(HEADER_SAVED) === "1") {
			return false;
		}
	}
	const response = await fetch(key, {
		credentials: "include",
		headers: { accept: "text/html" },
		priority: "low",
	});
	return savePage(key, response, epoch, saved);
}

async function warmOne(item, epoch) {
	const url = parseUrl(item.url);
	if (!url) {
		return false;
	}
	const page = item.kind === "page" || item.kind === "saved";
	const kind = classifyRequest(
		{
			method: "GET",
			url: url.href,
			mode: page ? "navigate" : "cors",
			destination: "",
			rsc: false,
		},
		config
	);
	const key = pageKey(url);
	if (page && kind === "navigate" && key !== OFFLINE_KEY) {
		return warmPage(key, epoch, item.kind === "saved");
	}
	if (item.kind === "data" && kind === "data") {
		const response = await fetch(key, {
			credentials: "include",
			priority: "low",
		});
		return saveData(key, response, epoch);
	}
	if (item.kind === "asset" && kind === "static") {
		return cacheAsset(key);
	}
	return false;
}

async function warm(items) {
	const epoch = userEpoch;
	const queue = limitWarmItems(items);
	let stored = 0;
	async function worker() {
		while (queue.length > 0 && epoch === userEpoch) {
			const item = queue.shift();
			// At most four requests run at a time on purpose.
			const ok = await warmOne(item, epoch).catch(() => false);
			if (ok) {
				stored += 1;
			}
		}
	}
	await Promise.all(Array.from({ length: WARM_PARALLEL }, () => worker()));
	return stored;
}

/** A warm-up starts only after the purges and session reports asked before it. */
function requestWarm(items) {
	const ready = controlQueue;
	const run = warmQueue.then(() => ready).then(() => warm(items));
	warmQueue = run.catch(noop);
	return run;
}

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------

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
				.then(() => offlineRefresh)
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
			networkOk: lastNetworkOk,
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
			.then(() => offlineRefresh)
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
	getUserEpoch: () => userEpoch,
};
try {
	self.importScripts?.("/sw-push.js"); // Alerts: public/sw-push.js
} catch {
	// A failed load must not stop the offline worker; it installs without alerts.
}
