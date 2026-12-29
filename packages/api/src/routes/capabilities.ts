import { Hono } from "hono";
import { chatAvailable } from "../lib/capabilities.ts";
import { proDiscordOn } from "../lib/pro-discord/config.ts";
import { semanticSearchReady } from "../lib/search-mode.ts";

const capabilities = new Hono();

// Public and cacheable: which optional features this server can serve, so a
// client can hide what is off. Three booleans and nothing else: no key, no key
// name, no provider and nothing about the caller.
//
// `semanticSearch` says what `POST /api/search` does right now: it is false
// when search answers by keyword only, that is without an embedding provider
// or a vector store, and with a store that holds no vectors or does not
// answer. The store is asked once in a while, not per request (search-mode).
capabilities.get("/", async (c) => {
	c.header("Cache-Control", "public, max-age=300");
	return c.json({
		chat: chatAvailable(),
		proDiscord: proDiscordOn(),
		semanticSearch: await semanticSearchReady(),
	});
});

export { capabilities };
