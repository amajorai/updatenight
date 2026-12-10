import { zValidator } from "@hono/zod-validator";
import { type Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import {
	activityQuerySchema,
	AgentConflictError,
	AgentCursorError,
	AgentNotFoundError,
	decisionBodySchema,
	objectIdSchema,
	settingsPatchSchema,
} from "../lib/agent/agent-contract.ts";
import { requireUserMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";

/**
 * The agent routes, mounted at /agent. All of them need a signed-in member,
 * and the guard refuses a cookie mutation from an untrusted origin. The
 * member is always the session's user; an id in the path that is not theirs
 * answers 404 as if it did not exist.
 *
 * - POST /actions/:actionId {decision}: approve or cancel a pending change
 * - POST /activity/:id/undo: undo a change once
 * - GET /activity?cursor=: the activity log, newest first
 * - GET and PATCH /settings: ask before changes, on by default
 */
const agent = new Hono<AppEnv>();

agent.use("*", requireUserMiddleware());
agent.use("*", bodyLimit({ maxSize: 4 * 1024 }));
agent.use("*", async (c, next) => {
	await next();
	c.header("Cache-Control", "private, no-store");
});

function userId(c: Context<AppEnv>): string {
	return (c.get("user") as { id: string }).id;
}

async function service() {
	const { agentService } = await import("../lib/agent/index.ts");
	return agentService();
}

// The answers of the errors the service throws on purpose.
function refusal(c: Context<AppEnv>, error: unknown) {
	if (error instanceof AgentNotFoundError) {
		return c.json({ error: "Not found" }, 404);
	}
	if (error instanceof AgentCursorError) {
		return c.json({ error: "Invalid cursor" }, 400);
	}
	if (error instanceof AgentConflictError) {
		return c.json({ error: error.message }, error.retry ? 429 : 409);
	}
	throw error;
}

agent.post(
	"/actions/:actionId",
	zValidator("json", decisionBodySchema),
	async (c) => {
		const actionId = objectIdSchema.safeParse(c.req.param("actionId"));
		if (!actionId.success) {
			return c.json({ error: "Not found" }, 404);
		}
		try {
			const agentApi = await service();
			return c.json(
				await agentApi.decide(
					userId(c),
					actionId.data,
					c.req.valid("json").decision
				)
			);
		} catch (error) {
			return refusal(c, error);
		}
	}
);

agent.post("/activity/:id/undo", async (c) => {
	const activityId = objectIdSchema.safeParse(c.req.param("id"));
	if (!activityId.success) {
		return c.json({ error: "Not found" }, 404);
	}
	try {
		const agentApi = await service();
		return c.json(await agentApi.undo(userId(c), activityId.data));
	} catch (error) {
		return refusal(c, error);
	}
});

agent.get("/activity", zValidator("query", activityQuerySchema), async (c) => {
	try {
		const agentApi = await service();
		return c.json(
			await agentApi.listActivity(userId(c), c.req.valid("query").cursor)
		);
	} catch (error) {
		return refusal(c, error);
	}
});

agent.get("/settings", async (c) => {
	const agentApi = await service();
	return c.json(await agentApi.getSettings(userId(c)));
});

agent.patch("/settings", zValidator("json", settingsPatchSchema), async (c) => {
	const agentApi = await service();
	return c.json(await agentApi.setSettings(userId(c), c.req.valid("json")));
});

export { agent };
