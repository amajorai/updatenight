import { zValidator } from "@hono/zod-validator";
import { directMessagesEnabled } from "@updatenight/config/direct-messages";
import type { DirectConversationRecord } from "@updatenight/db";
import { REPORT_REASONS } from "@updatenight/db/report-kinds";
import {
	MESSAGE_AUDIENCES,
	MESSAGE_BOXES,
	MESSAGE_MAX_LENGTH,
} from "@updatenight/types";
import { type Context, Hono } from "hono";
import { z } from "zod";
import { overReportLimit } from "../lib/file-report.ts";
import {
	acceptRequest,
	blockOther,
	clearConversation,
	deleteMessage,
	markRead,
	readSettings,
	reportMessage,
	saveAudience,
	unblock,
	unblockById,
} from "../lib/messages/changes.ts";
import { overMessageLimit } from "../lib/messages/limits.ts";
import {
	cleanMessage,
	type MessageRefusal,
	otherMember,
} from "../lib/messages/rules.ts";
import {
	contactOf,
	type SendResult,
	sendMessage,
	startConversation,
} from "../lib/messages/send.ts";
import {
	countUnread,
	findMine,
	listConversations,
	readConversation,
} from "../lib/messages/views.ts";
import { requireUserMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";
import { TOO_MANY_WRITES } from "./community-write-budget.ts";

export interface MessageRouteDeps {
	enabled: () => boolean;
	overLimit: typeof overMessageLimit;
}

const defaultDeps: MessageRouteDeps = {
	enabled: () => directMessagesEnabled(process.env),
	overLimit: overMessageLimit,
};

/** Whether an admin is signed in as somebody else. */
function isImpersonated(session: unknown): boolean {
	const found = session as { session?: { impersonatedBy?: unknown } } | null;
	return Boolean(found?.session?.impersonatedBy);
}

// One answer for a conversation of other people, a message that is not in
// it, and one that does not exist.
const NOT_FOUND = { error: "Not found" } as const;

const messageText = z
	.string()
	.max(MESSAGE_MAX_LENGTH)
	.transform(cleanMessage)
	.refine((value) => value.length > 0, "The message is empty");
const clientId = z.uuid();

const sendSchema = z.object({ body: messageText, clientId });
const startSchema = sendSchema.extend({
	handle: z.string().trim().min(1).max(64),
});
const settingsSchema = z.object({ allow: z.enum(MESSAGE_AUDIENCES) });
const readSchema = z.object({ messageId: z.string().max(64) });
const reportSchema = z.object({
	note: z.string().trim().max(500).optional(),
	reason: z.enum(REPORT_REASONS),
});
const listQuery = z.object({
	before: z.iso.datetime().optional(),
	box: z.enum(MESSAGE_BOXES).default("messages"),
});
const windowQuery = z.object({
	after: z.iso.datetime().optional(),
	before: z.string().max(64).optional(),
});

// A refusal never carries the message, and "closed" never says why.
const REFUSALS = {
	closed: [{ error: "You can't message this person right now." }, 403],
	limit: [TOO_MANY_WRITES, 429],
	"not-found": [NOT_FOUND, 404],
	unverified: [
		{ error: "Confirm your email address to send messages.", verify: true },
		403,
	],
	waiting: [
		{ error: "You can write again once your request is accepted." },
		409,
	],
} as const satisfies Record<MessageRefusal, readonly [object, number]>;

/** A refused validation, without the input: it can hold a message. */
const invalid = (
	result: { success: boolean },
	c: Context
): Response | undefined =>
	result.success ? undefined : c.json({ error: "Invalid request" }, 400);

/**
 * Direct messages, under /api/messages. Everything is a 404 while the switch
 * is off. Every route works for the signed-in person only and reaches a
 * conversation through `mine`, which checks that they are one of its two
 * people. There is no admin way in, and message text never goes to a log.
 */
export function createMessageRoutes(deps: MessageRouteDeps = defaultDeps) {
	const routes = new Hono<AppEnv>();
	routes.use("*", async (c, next) => {
		if (!deps.enabled()) {
			return c.json(NOT_FOUND, 404);
		}
		c.header("Cache-Control", "private, no-store");
		await next();
	});
	routes.use("*", requireUserMiddleware());
	// Messages are for the two people in them. An admin who signed in as one
	// of them can neither read nor write any.
	routes.use("*", async (c, next) => {
		if (isImpersonated(c.get("session"))) {
			return c.json({ error: "Messages are private to their account." }, 403);
		}
		await next();
	});

	const viewerId = (c: Context<AppEnv>) => c.get("user")?.id ?? "";

	/** Runs `action` with the conversation of the path when it is theirs. */
	async function mine(
		c: Context<AppEnv>,
		action: (
			conversation: DirectConversationRecord,
			userId: string
		) => Promise<Response>
	): Promise<Response> {
		const userId = viewerId(c);
		const conversation = await findMine(c.req.param("id") ?? "", userId);
		return conversation
			? await action(conversation, userId)
			: c.json(NOT_FOUND, 404);
	}

	/** `mine` for a change, within the limit for changes. */
	const change = (
		c: Context<AppEnv>,
		apply: (
			conversation: DirectConversationRecord,
			userId: string
		) => Promise<boolean>
	) =>
		mine(c, async (conversation, userId) => {
			if (await deps.overLimit("change", userId)) {
				return c.json(TOO_MANY_WRITES, 429);
			}
			return (await apply(conversation, userId))
				? c.json({ ok: true })
				: c.json(NOT_FOUND, 404);
		});

	const answer = (c: Context<AppEnv>, result: SendResult) => {
		if ("refused" in result) {
			const [body, status] = REFUSALS[result.refused];
			return c.json(body, status);
		}
		return c.json(result.sent, result.created ? 201 : 200);
	};

	routes.get("/unread", async (c) => c.json(await countUnread(viewerId(c))));

	routes.get("/settings", async (c) => c.json(await readSettings(viewerId(c))));

	routes.put(
		"/settings",
		zValidator("json", settingsSchema, invalid),
		async (c) => {
			const userId = viewerId(c);
			if (await deps.overLimit("change", userId)) {
				return c.json(TOO_MANY_WRITES, 429);
			}
			await saveAudience(userId, c.req.valid("json").allow);
			return c.json(await readSettings(userId));
		}
	);

	routes.delete("/blocks/:blockId", async (c) => {
		const userId = viewerId(c);
		if (await deps.overLimit("change", userId)) {
			return c.json(TOO_MANY_WRITES, 429);
		}
		return (await unblockById(userId, c.req.param("blockId")))
			? c.json({ ok: true })
			: c.json(NOT_FOUND, 404);
	});

	// What the Message button of a profile does for this person.
	routes.get("/with/:handle", async (c) => {
		const contact = await contactOf(c.req.param("handle"), viewerId(c));
		return contact ? c.json(contact) : c.json(NOT_FOUND, 404);
	});

	routes.get(
		"/conversations",
		zValidator("query", listQuery, invalid),
		async (c) => {
			const { before, box } = c.req.valid("query");
			return c.json(
				await listConversations(
					viewerId(c),
					box,
					before ? new Date(before) : undefined
				)
			);
		}
	);

	routes.post(
		"/conversations",
		zValidator("json", startSchema, invalid),
		async (c) => {
			const { handle, ...draft } = c.req.valid("json");
			return answer(
				c,
				await startConversation(handle, {
					...draft,
					overLimit: deps.overLimit,
					userId: viewerId(c),
				})
			);
		}
	);

	routes.get(
		"/conversations/:id",
		zValidator("query", windowQuery, invalid),
		(c) =>
			mine(c, async (conversation, userId) => {
				const { after, before } = c.req.valid("query");
				const detail = await readConversation(conversation, userId, {
					after: after ? new Date(after) : undefined,
					beforeId: before,
				});
				return detail ? c.json(detail) : c.json(NOT_FOUND, 404);
			})
	);

	// Deletes it for this person only.
	routes.delete("/conversations/:id", (c) =>
		change(c, async (conversation, userId) => {
			await clearConversation(conversation, userId);
			return true;
		})
	);

	routes.post(
		"/conversations/:id/messages",
		zValidator("json", sendSchema, invalid),
		(c) =>
			mine(c, async (conversation, userId) =>
				answer(
					c,
					await sendMessage(conversation, {
						...c.req.valid("json"),
						overLimit: deps.overLimit,
						userId,
					})
				)
			)
	);

	routes.post("/conversations/:id/accept", (c) => change(c, acceptRequest));

	routes.post(
		"/conversations/:id/read",
		zValidator("json", readSchema, invalid),
		(c) =>
			mine(c, async (conversation, userId) =>
				(await markRead(conversation, userId, c.req.valid("json").messageId))
					? c.json({ ok: true })
					: c.json(NOT_FOUND, 404)
			)
	);

	routes.put("/conversations/:id/block", (c) =>
		change(c, async (conversation, userId) => {
			await blockOther(conversation, userId);
			return true;
		})
	);

	routes.delete("/conversations/:id/block", (c) =>
		change(c, async (conversation, userId) => {
			await unblock(userId, otherMember(conversation, userId));
			return true;
		})
	);

	routes.delete("/conversations/:id/messages/:messageId", (c) =>
		change(c, (conversation, userId) =>
			deleteMessage(conversation, userId, c.req.param("messageId"))
		)
	);

	routes.post(
		"/conversations/:id/messages/:messageId/report",
		zValidator("json", reportSchema, invalid),
		(c) =>
			mine(c, async (conversation, userId) => {
				if (await overReportLimit(userId)) {
					return c.json(TOO_MANY_WRITES, 429);
				}
				const filed = await reportMessage(
					conversation,
					userId,
					c.req.param("messageId") ?? "",
					c.req.valid("json")
				);
				return filed ? c.json({ ok: true }, 201) : c.json(NOT_FOUND, 404);
			})
	);

	return routes;
}

export const messages = createMessageRoutes();
