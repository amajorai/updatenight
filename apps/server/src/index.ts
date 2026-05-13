import { devToolsMiddleware } from "@ai-sdk/devtools";
import { google } from "@ai-sdk/google";
import { initOtel, trackServer } from "@updatenight/analytics";
import { app as apiApp } from "@updatenight/api";
import { auth } from "@updatenight/auth";
import { bootstrapPg, connectMongo } from "@updatenight/db";
import { env } from "@updatenight/env/server";
import { convertToModelMessages, streamText, wrapLanguageModel } from "ai";
import { initLogger } from "evlog";
import { createAILogger, createEvlogIntegration } from "evlog/ai";
import { createAxiomDrain } from "evlog/axiom";
import {
	type BetterAuthInstance,
	createAuthMiddleware,
} from "evlog/better-auth";
import { type EvlogVariables, evlog } from "evlog/hono";
import { createDrainPipeline } from "evlog/pipeline";
import { Hono } from "hono";
import { cors } from "hono/cors";

initOtel({ serviceName: "updatenight-server" });

const axiomDrain =
	env.AXIOM_API_KEY && env.AXIOM_DATASET
		? createDrainPipeline({
				batch: { size: 50, intervalMs: 5000 },
				retry: { maxAttempts: 3 },
			})(
				createAxiomDrain({
					apiKey: env.AXIOM_API_KEY,
					dataset: env.AXIOM_DATASET,
				})
			)
		: undefined;

initLogger({
	env: { service: "updatenight-server" },
	...(axiomDrain && { drain: axiomDrain }),
});

trackServer("server.start", { env: process.env.NODE_ENV });

connectMongo().catch(console.error);
bootstrapPg().catch(console.error);

const identifyUser = createAuthMiddleware(auth as BetterAuthInstance, {
	exclude: ["/api/auth/**"],
	maskEmail: true,
});

const server = new Hono<EvlogVariables>();

server.use(evlog());
server.use("*", async (c, next) => {
	await identifyUser(c.get("log"), c.req.raw.headers, c.req.path);
	await next();
});

server.use(
	"/*",
	cors({
		origin: env.CORS_ORIGIN,
		allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
		allowHeaders: ["Content-Type", "Authorization"],
		credentials: true,
	})
);

// Mount the API package routes
server.route("/api", apiApp);

server.post("/ai", async (c) => {
	const body = await c.req.json();
	const uiMessages = body.messages || [];
	const ai = createAILogger(c.get("log"));
	const model = wrapLanguageModel({
		model: google("gemini-3.1-flash-lite"),
		middleware: devToolsMiddleware(),
	});
	const result = streamText({
		model: ai.wrap(model),
		messages: await convertToModelMessages(uiMessages),
		experimental_telemetry: {
			isEnabled: true,
			integrations: [createEvlogIntegration(ai)],
		},
	});

	return result.toUIMessageStreamResponse();
});

server.get("/health", (c) => c.text("OK"));

export default server;
