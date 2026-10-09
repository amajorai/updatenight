import { devToolsMiddleware } from "@ai-sdk/devtools";
import { google } from "@ai-sdk/google";
import { trackServer } from "@updatenight/analytics";
import { app as apiApp } from "@updatenight/api";
import {
	checkAndConsumeQuota,
	getOrCreatePersonalOrg,
	getUserTier,
} from "@updatenight/api/quota";
import { auth } from "@updatenight/auth";
import { trustedMutation } from "@updatenight/config/security";
import { bootstrapPg, connectMongo } from "@updatenight/db";
import { env } from "@updatenight/env/server";
import { convertToModelMessages, streamText, wrapLanguageModel } from "ai";
import { initLogger } from "evlog";
import { createAILogger, createEvlogIntegration } from "evlog/ai";
import {
	type BetterAuthInstance,
	createAuthMiddleware,
} from "evlog/better-auth";
import { type EvlogVariables, evlog } from "evlog/hono";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import { chatInput, reserveChatStream } from "./ai-security";

initLogger({
	env: { service: "updatenight-server" },
});

trackServer("server.start", { env: process.env.NODE_ENV });

connectMongo().catch(console.error);
bootstrapPg().catch(console.error);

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

server.use(evlog());
server.use("*", async (c, next) => {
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
			const extensionOrigins = (process.env.CORS_EXTENSION_ORIGINS ?? "")
				.split(",")
				.map((value) => value.trim())
				.filter(Boolean);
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

server.post(
	"/ai",
	bodyLimit({
		maxSize: 128 * 1024,
		onError: (c) => c.json({ error: "Chat body too large" }, 413),
	}),
	async (c) => {
		if (!trustedMutation(c.req.raw.headers, c.req.url, [env.CORS_ORIGIN])) {
			return c.json({ error: "Forbidden origin" }, 403);
		}
		const session = await auth.api.getSession({ headers: c.req.raw.headers });
		if (!session?.user) {
			return c.json({ error: "Unauthorized" }, 401);
		}
		const parsed = chatInput.safeParse(await c.req.json().catch(() => null));
		if (!parsed.success) {
			return c.json({ error: "Invalid chat history" }, 400);
		}
		const release = reserveChatStream(session.user.id);
		if (!release) {
			return c.json({ error: "Chat capacity exhausted" }, 429);
		}
		let streaming = false;
		try {
			const user = session.user;
			const tier = await getUserTier(user.id);
			const orgId = await getOrCreatePersonalOrg(
				user.id,
				user.name,
				user.email
			);
			if (!(await checkAndConsumeQuota(orgId, tier, "chat"))) {
				return c.json({ error: "quota_exceeded" }, 429);
			}
			const uiMessages = parsed.data.messages;
			const ai = createAILogger(c.get("log"));
			const baseModel = google("gemini-3.1-flash-lite");
			const model =
				process.env.NODE_ENV === "production"
					? baseModel
					: wrapLanguageModel({
							model: baseModel,
							middleware: devToolsMiddleware(),
						});
			const modelMessages = await convertToModelMessages(uiMessages);
			const result = streamText({
				model: ai.wrap(model),
				messages: modelMessages,
				maxOutputTokens: 2048,
				abortSignal: AbortSignal.any([
					c.req.raw.signal,
					AbortSignal.timeout(30_000),
				]),
				onFinish: release,
				onError: release,
				onAbort: release,
				experimental_telemetry: {
					isEnabled: true,
					integrations: [createEvlogIntegration(ai)],
				},
			});

			const response = result.toUIMessageStreamResponse();
			streaming = true;
			return response;
		} catch (err) {
			console.error("[/ai] error:", err);
			return c.json({ error: "Chat failed" }, 500);
		} finally {
			if (!streaming) {
				release();
			}
		}
	}
);

server.get("/health", (c) => c.text("OK"));

export default server;
