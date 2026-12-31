/*
 * The offline worker's names, limits and lists. Loaded by sw.js, before its
 * other parts. Each part has a scope of its own and shares its names with
 * the later ones through `self.__un`. After a change here: see PARTS in sw.js.
 */
{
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
	/** Longer: without a network the stored copy of a page is all there is. */
	const COPY_READ_TIMEOUT_MS = 3000;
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
	const DATA_PATHS = [
		"/api/entries",
		"/api/news",
		"/api/brands",
		"/api/library",
	];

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
	const UNSAFE_PATH_PATTERN =
		/(?:^|\/)\.{1,2}(?:\/|$)|\\|%[0-9a-f]{2}|\p{Cc}/iu;
	const TITLE_PATTERN = /<title[^>]*>([^<]*)<\/title>/i;
	/** The build files a page names, and the logo in its menu and footer. */
	const ASSET_URL_PATTERN =
		/\/logo\.svg|\/_next\/static\/[A-Za-z0-9_\-./~%@[\]()!+,=]+\.(?:js|css|woff2?|ttf|otf)/g;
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

	self.__un = {
		VERSION,
		CACHE_PREFIX,
		CACHE_NAMES,
		CURRENT_CACHES,
		USER_CACHES,
		USER_DATABASES,
		LIMITS,
		NETWORK_TIMEOUT_MS,
		CACHE_READ_TIMEOUT_MS,
		COPY_READ_TIMEOUT_MS,
		TRIM_INTERVAL_MS,
		OFFLINE_REFRESH_MS,
		OFFLINE_RETRY_MS,
		NETWORK_REPORT_INTERVAL_MS,
		STATIC_TOUCH_AFTER_MS,
		WARM_FRESH_MS,
		WARM_PARALLEL,
		WARM_LIMITS,
		MAX_ASSETS_PER_DOCUMENT,
		DATABASE_DELETE_TIMEOUT_MS,
		OFFLINE_PATH,
		HEADER_CACHED_AT,
		HEADER_TITLE,
		HEADER_SAVED,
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
	};
}
