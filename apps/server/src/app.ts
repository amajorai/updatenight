import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { trackServer } from "@updatenight/analytics";
import {
	app as apiApp,
	startAlertsInServer,
	startAutoScrapeInServer,
	startCrossPostsInServer,
	startDomainRatingInServer,
	startDomainRecheckInServer,
	startEventWebhooksInServer,
	startIndexNowInServer,
	startInsightRollupInServer,
	startNewsletterInServer,
	startOutreachInServer,
	startPhotoChecksInServer,
	startPostCheckInServer,
	startProDiscordInServer,
	startReferenceImportInServer,
	startSecurityFeedInServer,
	startTodoGithubInServer,
} from "@updatenight/api";
import { noteWebServer } from "@updatenight/api/caller-address";
import { auth } from "@updatenight/auth";
import { legacyApexCookieClears } from "@updatenight/auth/cookie-domain";
import { configuredExtensionOrigins } from "@updatenight/config/security";
import { serverStop } from "@updatenight/config/server-stop";
import { bootstrapPg, connectMongo, syncCatalogStore } from "@updatenight/db";
import { env } from "@updatenight/env/server";
import { initLogger } from "evlog";
import {
	type BetterAuthInstance,
	createAuthMiddleware,
} from "evlog/better-auth";
import type { EvlogVariables } from "evlog/hono";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { aiChat } from "./ai.ts";
import { clientErrorHandler } from "./client-errors.ts";
import {
	type RequestIdVariables,
	requestId,
	tagConsoleWithRequestId,
	VERSION_HEADER,
} from "./log-context.ts";
import { createMcpApplication, MCP_REQUESTS_PER_MINUTE } from "./mcp.ts";
import { createWindowLimiter, rateLimit } from "./rate-limit.ts";
import { loggedPath, requestLog } from "./request-log.ts";
import { handleServerError } from "./server-error.ts";
import { startVectorStore } from "./vector-store.ts";
import { SERVER_COMMIT, SERVER_VERSION, versionBody } from "./version.ts";
import { webHandoffLocation } from "./web-handoff.ts";

// Every wide event names the build; every console line printed inside a
// request starts with its id (log-context.ts).
initLogger({
	env: {
		service: "updatenight-server",
		version: SERVER_VERSION,
		...(SERVER_COMMIT ? { commitHash: SERVER_COMMIT } : {}),
	},
});
tagConsoleWithRequestId();
console.info(`[server] build ${SERVER_VERSION}`);

trackServer("server.start", { env: process.env.NODE_ENV });

const catalogStoreDirectory = resolve(
	process.env.UPDATENIGHT_CATALOG_STORE_DIR ??
		fileURLToPath(new URL("../../../catalog-store", import.meta.url))
);
const catalogStoreReady = connectMongo()
	.then(() => syncCatalogStore(catalogStoreDirectory))
	.then((result) => {
		console.info("[catalog-store] synchronized", result);
	})
	.catch((error: unknown) => {
		console.error("[catalog-store] synchronization failed", error);
	});
startVectorStore(process.env, bootstrapPg).catch(console.error);
// News feeds and YouTube-checked trending tools, when AUTO_SCRAPE_ENABLED.
startAutoScrapeInServer().catch(console.error);
// Newsletter drafts and sends at their times, when NEWSLETTER_ENABLED or
// NEWSLETTER_SEND_ENABLED is set; picks up a send a restart left behind.
startNewsletterInServer().catch(console.error);
// Outreach send tick and daily finder, only when OUTREACH_SCHEDULER_ENABLED.
startOutreachInServer().catch(console.error);
// Tools linked in public posts, only when REFERENCE_IMPORT_ENABLED is "true".
startReferenceImportInServer().catch(console.error);
// Verified domains read again, so a badge goes when its proof goes; on
// unless DOMAIN_RECHECK_ENABLED is "false".
startDomainRecheckInServer().catch(console.error);
// The daily score of our own domain, only when OPEN_PAGE_RANK_API_KEY is set.
startDomainRatingInServer().catch(console.error);
// Closed issues and merged pull requests of members who asked for it, onto
// their todo lists; only when TODO_GITHUB_ENABLED is "true" with its token.
startTodoGithubInServer().catch(console.error);
// Telegram and browser alerts, only when TELEGRAM_ALERTS_ENABLED or
// WEB_PUSH_ENABLED is set with its keys: checks digests, and sets the bot
// webhook only with TELEGRAM_SET_WEBHOOK=1 (the relay worker may own it).
startAlertsInServer().catch(console.error);
// Copies of posts for linked accounts, when SOCIAL_LINKS_ENABLED is set with
// its key; picks up what a restart left behind.
startCrossPostsInServer();
// Places in the private Discord group of Pro, only when DISCORD_PRO_ENABLED
// is set with its settings: gives them, and takes them back after Pro ends.
startProDiscordInServer().catch(console.error);
// Daily totals per member for the Insights page, once an hour.
startInsightRollupInServer().catch(console.error);
// New public posts read by a model, which hides spam and abuse for a review;
// only when POST_CHECK_ENABLED is "true" and OPENCODE_API_KEY is set.
startPostCheckInServer().catch(console.error);
// Photos of deleted or changed posts whose files still have to move away from
// their public address.
startPhotoChecksInServer();

// Reads new security advisories every few hours, only when
// SECURITY_FEED_ENABLED is "true".
startSecurityFeedInServer().catch(console.error);
// Signed posts about new stories and tools to addresses of members, only
// when EVENT_WEBHOOKS_ENABLED is "true" with its key.
startEventWebhooksInServer().catch(console.error);
// New pages told to Bing and the other IndexNow engines once an hour, only
// when INDEXNOW_ENABLED is "true" with its key.
startIndexNowInServer().catch(console.error);

const identifyUser = createAuthMiddleware(auth as BetterAuthInstance, {
	exclude: ["/api/auth/**"],
	// The log names a person by id only, never by email or name.
	fields: ["id"],
	maskEmail: true,
});

const server = new Hono<EvlogVariables & RequestIdVariables>();

// The log keeps the details (one JSON line with the request id, route, user
// id, build and stack, server-error.ts); the client gets a plain answer with
// the request id, so error names and messages from the database or a
// library never reach a browser.
server.onError((err, c) => handleServerError(err, c));

// First: every request, /ping included, gets its id and the build header.
server.use(requestId());

// While the server stops, nobody keeps a connection to it for later.
server.use(async (c, next) => {
	await next();
	if (serverStop.stopping()) {
		c.header("Connection", "close");
	}
});

// Learns from each signed request that the web server signs, so limits per
// visitor stop trusting unsigned forwarded addresses (caller-address.ts).
server.use(async (c, next) => {
	noteWebServer(c.req.raw.headers);
	await next();
});

server.get("/ping", (c) => c.text("pong"));

// The build that answers (also in the X-App-Version header of every answer).
server.get("/version", (c) => {
	c.header("Cache-Control", "no-store");
	return c.json(versionBody());
});

// API answers are data, not pages: search engines keep them out of the
// index. The public pages, sitemaps and feeds live on the web host. (No
// robots.txt here: a host name could serve both one day.)
server.use("/api/*", async (c, next) => {
	c.header("X-Robots-Tag", "noindex");
	await next();
});

// The request log never holds a reader's token (request-log.ts).
server.use(requestLog());
server.use("*", async (c, next) => {
	await catalogStoreReady;
	await identifyUser(c.get("log"), c.req.raw.headers, loggedPath(c.req.path));
	await next();
});

server.use(
	"/*",
	cors({
		origin: (origin) => {
			if (!origin || origin === env.CORS_ORIGIN) {
				return origin || env.CORS_ORIGIN;
			}
			const extensionOrigins = configuredExtensionOrigins(
				process.env.CORS_EXTENSION_ORIGINS
			);
			if (extensionOrigins.includes(origin)) {
				return origin;
			}
			return env.CORS_ORIGIN;
		},
		allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
		allowHeaders: ["Content-Type", "Authorization", "X-Request-Id"],
		exposeHeaders: ["X-Request-Id", VERSION_HEADER],
		credentials: true,
	})
);

// Expire the auth cookies an older release scoped to the site's apex, so the
// session token stops reaching the third-party hosts under it
// (legacyApexCookieClears in @updatenight/auth/cookie-domain).
server.use("/*", async (c, next) => {
	await next();
	const clears = legacyApexCookieClears(env, c.req.header("cookie"));
	if (clears.length === 0) {
		return;
	}
	try {
		for (const value of clears) {
			c.res.headers.append("Set-Cookie", value);
		}
	} catch {
		// A response with immutable headers, such as a proxied fetch: copy it.
		c.res = new Response(c.res.body, c.res);
		for (const value of clears) {
			c.res.headers.append("Set-Cookie", value);
		}
	}
});

// An OAuth callback or verification link that reached this host continues on
// the web host, where the session cookie belongs (./web-handoff.ts).
server.use("/api/auth/*", async (c, next) => {
	const location = webHandoffLocation(
		{
			cookie: c.req.header("cookie"),
			method: c.req.method,
			url: c.req.url,
		},
		env.CORS_ORIGIN
	);
	if (location) {
		return c.redirect(location, 302);
	}
	await next();
});

// Errors that happened in a browser, with the error id the person saw
// (client-errors.ts). Before the API package, which has no such route.
server.post("/api/client-errors", clientErrorHandler());

// Mount the API package routes
server.route("/api", apiApp);

const mcpKnownHosts = [
	"updatenight.com",
	"server.updatenight.com",
	"api.updatenight.com",
	"localhost",
	"127.0.0.1",
	"[::1]",
] as const;
const mcpEnvironmentHosts = [
	new URL(env.BETTER_AUTH_URL).hostname,
	new URL(env.CORS_ORIGIN).hostname,
];
const mcpAllowedHosts = [
	...new Set([...mcpKnownHosts, ...mcpEnvironmentHosts]),
];
const mcpHttp = createMcpApplication({
	allowedHosts: mcpAllowedHosts,
	allowedOrigins: mcpAllowedHosts,
	requestApi: (request) => apiApp.fetch(request),
});
// The hosted MCP endpoint is open to anyone: each address gets so many
// requests a minute, and over that a 429 with Retry-After.
const mcpRateLimit = rateLimit(
	createWindowLimiter({ limit: MCP_REQUESTS_PER_MINUTE, windowMs: 60_000 })
);
server.all("/mcp", mcpRateLimit, (c) => mcpHttp.fetch(c.req.raw));
server.all("/mcp/", mcpRateLimit, (c) => mcpHttp.fetch(c.req.raw));

server.route("/ai", aiChat);

server.get("/health", (c) => c.text("OK"));

export default server;
