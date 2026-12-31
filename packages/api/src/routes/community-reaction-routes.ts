import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { fireAlert } from "../lib/alerts/events.ts";
import { alertReaction } from "../lib/alerts/reaction-alert.ts";
import {
	setAllowReactions,
	setReaction,
	whoReacted,
} from "../lib/post-reactions.ts";
import {
	allowReactionsSchema,
	reactionInputSchema,
} from "../lib/reaction-emoji.ts";
import { requireUserMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";
import { overWriteBudget, TOO_MANY_WRITES } from "./community-write-budget.ts";

// Emoji reactions on posts, articles and their replies, and the switch of
// their author. Mounted at "/" by community.ts. The like has its own route.
const reactions = new Hono<AppEnv>();

const NOT_FOUND = { error: "Post not found." } as const;

/** Why a reaction was not taken, and the status that goes with it. */
const REFUSALS = {
	blocked: { error: "You cannot react to this post.", status: 403 },
	full: { error: "There is no room for another reaction.", status: 409 },
	not_found: { ...NOT_FOUND, status: 404 },
	off: { error: "The author turned reactions off.", status: 403 },
} as const;

// Adds a reaction (`on`) or takes it back. Safe to send twice.
reactions.post(
	"/feed/:postId/reactions",
	requireUserMiddleware(),
	zValidator("json", reactionInputSchema),
	async (c) => {
		const user = c.get("user");
		if (!user) {
			return c.json({ error: "Unauthorized" }, 401);
		}
		if (await overWriteBudget("like", user.id)) {
			return c.json(TOO_MANY_WRITES, 429);
		}
		const postId = c.req.param("postId");
		const input = c.req.valid("json");
		const result = await setReaction(user.id, postId, input);
		if (result.state !== "saved") {
			const { error, status } = REFUSALS[result.state];
			return c.json({ error }, status);
		}
		if (result.added) {
			const { authorId, isReply, text } = result.added;
			// Goes out after the answer and never fails the reaction.
			fireAlert(
				alertReaction({
					actorId: user.id,
					emoji: input.emoji,
					isReply,
					ownerId: authorId,
					postId,
					text,
				})
			);
		}
		return c.json({ reactions: result.reactions });
	}
);

// Who reacted, by reaction. Only people with a public page are named.
reactions.get("/posts/:postId/reactions", async (c) => {
	const found = await whoReacted(c.req.param("postId"), c.get("user")?.id);
	return found ? c.json({ reactions: found }) : c.json(NOT_FOUND, 404);
});

// The author's "Allow reactions" switch, on a post or article that is out.
reactions.put(
	"/posts/:postId/allow-reactions",
	requireUserMiddleware(),
	zValidator("json", allowReactionsSchema),
	async (c) => {
		const user = c.get("user");
		if (!user) {
			return c.json({ error: "Unauthorized" }, 401);
		}
		if (await overWriteBudget("edit", user.id)) {
			return c.json(TOO_MANY_WRITES, 429);
		}
		const { allow } = c.req.valid("json");
		const saved = await setAllowReactions(
			user.id,
			c.req.param("postId"),
			allow
		);
		return saved ? c.json(saved) : c.json(NOT_FOUND, 404);
	}
);

export { reactions as communityReactionRoutes };
