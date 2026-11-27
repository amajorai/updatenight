import { Hono } from "hono";
import { getCapabilities } from "../lib/capabilities.ts";

const capabilities = new Hono();

// Public and cacheable: which optional features this server can serve, so a
// client can hide what is off. Two booleans and nothing else: no key, no key
// name, no provider and nothing about the caller.
capabilities.get("/", (c) => {
	c.header("Cache-Control", "public, max-age=300");
	return c.json(getCapabilities());
});

export { capabilities };
