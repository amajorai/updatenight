import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { trackServer } from "@updatenight/analytics";
import { app as apiApp, startAutoScrapeInServer } from "@updatenight/api";
import { auth } from "@updatenight/auth";
import { configuredExtensionOrigins } from "@updatenight/config/security";
import { bootstrapPg, connectMongo, syncCatalogStore } from "@updatenight/db";
import { env } from "@updatenight/env/server";
import { initLogger } from "evlog";
import {
	type BetterAuthInstance,
	createAuthMiddleware,
} from "evlog/better-auth";
import { type EvlogVariables, evlog } from "evlog/hono";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { aiChat } from "./ai.ts";
import { createMcpApplication, MCP_REQUESTS_PER_MINUTE } from "./mcp.ts";
import { createWindowLimiter, rateLimit } from "./rate-limit.ts";
import { startVectorStore } from "./vector-store.ts";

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

const identifyUser = createAuthMiddleware(auth as BetterAuthInstance, {
	exclude: ["/api/auth/**"],
	maskEmail: true,
});

const server = new Hono<EvlogVariables>();

server.onError((err, c) => {
	console.error(
		"[server] unhandled error:",
		err.constructor.name,
		err.message,
		err.stack
	);
	return c.json({ error: err.constructor.name, message: err.message }, 500);
});

server.get("/ping", (c) => c.text("pong"));

// API answers are data, not pages: search engines keep them out of the
// index. The public pages, sitemaps and feeds live on the web host. (No
// robots.txt here: a host name could serve both one day.)
server.use("/api/*", async (c, next) => {
	c.header("X-Robots-Tag", "noindex");
	await next();
});

server.use(evlog());
server.use("*", async (c, next) => {
	await catalogStoreReady;
	await identifyUser(c.get("log"), c.req.raw.headers, c.req.path);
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
