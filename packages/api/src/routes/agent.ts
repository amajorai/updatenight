import { zValidator } from "@hono/zod-validator";
import { type Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import {
	AgentConflictError,
	AgentCursorError,
	AgentNotFoundError,
	activityQuerySchema,
	decisionBodySchema,
	objectIdSchema,
	settingsPatchSchema,
} from "../lib/agent/agent-contract.ts";
import {
	chatIdSchema,
	conversationTitleSchema,
} from "../lib/agent/agent-conversation-turns.ts";
import { requireUserMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";
import { agentPictures } from "./agent-pictures.ts";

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
 * - GET /conversations?cursor=: the saved chats, last changed first
 * - GET /conversations/:id: one saved chat with its messages
 * - PATCH /conversations/:id {title}: rename a saved chat
 * - DELETE /conversations/:id: delete a saved chat
 * - GET /tasks/:taskId: one subagent task with its steps and result
 * - /pictures: the pictures of the chats, see agent-pictures.ts
 */
const agent = new Hono<AppEnv>();

// First, because a picture is larger than the other bodies may be.
agent.route("/pictures", agentPictures);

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

const conversationsQuerySchema = z.strictObject({
	cursor: z.string().max(64).optional(),
});
const renameBodySchema = z.strictObject({ title: conversationTitleSchema });

async function conversations() {
	return await import("../lib/agent/agent-conversations.ts");
}

agent.get(
	"/conversations",
	zValidator("query", conversationsQuerySchema),
	async (c) => {
		const store = await conversations();
		try {
			return c.json(
				await store.listConversations(userId(c), c.req.valid("query").cursor)
			);
		} catch (error) {
			if (error instanceof store.ConversationCursorError) {
				return c.json({ error: "Invalid cursor" }, 400);
			}
			throw error;
		}
	}
);

agent.get("/conversations/:id", async (c) => {
	const chatId = chatIdSchema.safeParse(c.req.param("id"));
	if (!chatId.success) {
		return c.json({ error: "Not found" }, 404);
	}
	const store = await conversations();
	const conversation = await store.getConversation(userId(c), chatId.data);
	if (!conversation) {
		return c.json({ error: "Not found" }, 404);
	}
	return c.json(conversation);
});

agent.patch(
	"/conversations/:id",
	zValidator("json", renameBodySchema),
	async (c) => {
		const chatId = chatIdSchema.safeParse(c.req.param("id"));
		if (!chatId.success) {
			return c.json({ error: "Not found" }, 404);
		}
		const store = await conversations();
		const renamed = await store.renameConversation(
			userId(c),
			chatId.data,
			c.req.valid("json").title
		);
		if (!renamed) {
			return c.json({ error: "Not found" }, 404);
		}
		return c.json(renamed);
	}
);

agent.delete("/conversations/:id", async (c) => {
	const chatId = chatIdSchema.safeParse(c.req.param("id"));
	if (!chatId.success) {
		return c.json({ error: "Not found" }, 404);
	}
	const store = await conversations();
	if (!(await store.deleteConversation(userId(c), chatId.data))) {
		return c.json({ error: "Not found" }, 404);
	}
	return c.json({ deleted: true });
});

agent.get("/tasks/:taskId", async (c) => {
	const { getTask, taskIdSchema } = await import("../lib/agent/agent-tasks.ts");
	const taskId = taskIdSchema.safeParse(c.req.param("taskId"));
	if (!taskId.success) {
		return c.json({ error: "Not found" }, 404);
	}
	const task = await getTask(userId(c), taskId.data);
	if (!task) {
		return c.json({ error: "Not found" }, 404);
	}
	return c.json(task);
});

export { agent };
