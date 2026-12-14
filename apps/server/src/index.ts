import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { trackServer } from "@updatenight/analytics";
import {
	app as apiApp,
	startAutoScrapeInServer,
	startDomainRecheckInServer,
	startNewsletterInServer,
	startOutreachInServer,
} from "@updatenight/api";
import { auth } from "@updatenight/auth";
import { legacyApexCookieClears } from "@updatenight/auth/cookie-domain";
import { configuredExtensionOrigins } from "@updatenight/config/security";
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
import { HTTPException } from "hono/http-exception";
import { aiChat } from "./ai.ts";
import { createMcpApplication, MCP_REQUESTS_PER_MINUTE } from "./mcp.ts";
import { createWindowLimiter, rateLimit } from "./rate-limit.ts";
import { loggedPath, requestLog } from "./request-log.ts";
import { startVectorStore } from "./vector-store.ts";
import { webHandoffLocation } from "./web-handoff.ts";

initLogger({
	env: { service: "updatenight-server" },
});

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
// Verified domains read again, so a badge goes when its proof goes; on
// unless DOMAIN_RECHECK_ENABLED is "false".
startDomainRecheckInServer().catch(console.error);

const identifyUser = createAuthMiddleware(auth as BetterAuthInstance, {
	exclude: ["/api/auth/**"],
	maskEmail: true,
});

const server = new Hono<EvlogVariables>();

// The log keeps the details; the client gets a plain answer, so error
// names and messages from the database or a library never reach a browser.
server.onError((err, c) => {
	if (err instanceof HTTPException) {
		return err.getResponse();
	}
	console.error(
		"[server] unhandled error:",
		err.constructor.name,
		err.message,
		err.stack
	);
	return c.json(
		{ error: "internal_error", message: "Something went wrong. Try again." },
		500
	);
});

server.get("/ping", (c) => c.text("pong"));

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
		allowHeaders: ["Content-Type", "Authorization"],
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
