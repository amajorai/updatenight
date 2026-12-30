import { zValidator } from "@hono/zod-validator";
import { isDuplicateKeyError } from "@updatenight/db/duplicate-key";
import { SHARED_STACK_MAX_PER_OWNER } from "@updatenight/types/stack";
import { Hono } from "hono";
import { z } from "zod";
import {
	admitStackShare,
	PublicWriteLimitError,
} from "../lib/public-writes.ts";
import {
	isSharedStackId,
	newSharedStackId,
	readSharedStack,
	type StoredStack,
	sharedStackIdOfSending,
	sharedStackInput,
	sharedStackUpdate,
	stackItemsFor,
	toStackSummary,
} from "../lib/shared-stacks.ts";
import { readStackDirectory } from "../lib/stack-directory.ts";
import { requireUserMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";

/**
 * Shared stacks: a list of catalog entries somebody published from their
 * Stack under a link of its own.
 *
 * - GET /stacks: the Stacks directory, the known stacks and the stacks
 *   their owners listed. Open to everybody.
 * - POST /stacks: share the entries named in the request. Signed in only. A
 *   request with the `stackKey` of an earlier one answers the stack that one
 *   made, with 200.
 * - GET /stacks/mine: the caller's own shared stacks, last changed first.
 * - GET /stacks/:id: the public page of one stack. Open to everybody.
 * - PATCH /stacks/:id: change the title, the description or the entries.
 *   Only the owner.
 * - DELETE /stacks/:id: remove the stack and its link. Only the owner.
 */
const stacks = new Hono<AppEnv>();

const TOO_MANY_WRITES = { error: "Too many requests" } as const;
const NOT_FOUND = { error: "Stack not found." } as const;
const NOT_THE_OWNER = {
	error: "Only the owner can change this stack.",
} as const;
const NOTHING_LISTED = {
	error: "None of these items are in the catalog.",
} as const;
const TOO_MANY_STACKS = {
	error: `You can share up to ${SHARED_STACK_MAX_PER_OWNER} stacks. Delete one to share another.`,
} as const;

// A fresh id can, very rarely, be taken already: try another one.
const ID_ATTEMPTS = 3;

// True when the user's hourly budget or the global daily budget for writes
// of shared stacks is used up. The handlers answer 429 then.
async function overStackBudget(userId: string): Promise<boolean> {
	try {
		await admitStackShare(userId);
		return false;
	} catch (error) {
		if (error instanceof PublicWriteLimitError) {
			return true;
		}
		throw error;
	}
}

// The stack under this id, when the caller may change it. Otherwise the
// answer to send: 404 for no stack, 403 for somebody else's.
async function ownStack(
	publicId: string,
	userId: string
): Promise<
	| { stack: StoredStack }
	| { refusal: typeof NOT_FOUND; status: 404 }
	| { refusal: typeof NOT_THE_OWNER; status: 403 }
> {
	if (!isSharedStackId(publicId)) {
		return { refusal: NOT_FOUND, status: 404 };
	}
	const { SharedStack } = await import("@updatenight/db");
	const stack = await SharedStack.findOne({
		publicId,
	}).lean<StoredStack | null>();
	if (!stack) {
		return { refusal: NOT_FOUND, status: 404 };
	}
	if (stack.ownerId !== userId) {
		return { refusal: NOT_THE_OWNER, status: 403 };
	}
	return { stack };
}

// The stack an earlier request of the same sending made, or null.
async function stackOfSending(
	publicId: string | null,
	ownerId: string
): Promise<StoredStack | null> {
	if (!publicId) {
		return null;
	}
	const { SharedStack } = await import("@updatenight/db");
	return await SharedStack.findOne({
		ownerId,
		publicId,
	}).lean<StoredStack | null>();
}

stacks.post(
	"/",
	requireUserMiddleware(),
	zValidator("json", sharedStackInput),
	async (c) => {
		const user = c.get("user") as { id: string };
		const input = c.req.valid("json");
		const sendingId = input.stackKey
			? sharedStackIdOfSending(user.id, input.stackKey)
			: null;
		// Before every limit: a second try of a sending adds nothing.
		const earlier = await stackOfSending(sendingId, user.id);
		if (earlier) {
			return c.json(toStackSummary(earlier), 200);
		}
		if (await overStackBudget(user.id)) {
			return c.json(TOO_MANY_WRITES, 429);
		}
		const { SharedStack } = await import("@updatenight/db");
		const owned = await SharedStack.countDocuments({ ownerId: user.id });
		if (owned >= SHARED_STACK_MAX_PER_OWNER) {
			return c.json(TOO_MANY_STACKS, 409);
		}
		const items = await stackItemsFor(input.items);
		if (items.length === 0) {
			return c.json(NOTHING_LISTED, 400);
		}
		for (let attempt = 1; ; attempt += 1) {
			try {
				const created = await SharedStack.create({
					publicId: attempt === 1 && sendingId ? sendingId : newSharedStackId(),
					ownerId: user.id,
					title: input.title,
					description: input.description ?? "",
					items,
					listed: input.listed === true,
				});
				return c.json(
					toStackSummary(created.toObject() as unknown as StoredStack),
					201
				);
			} catch (error) {
				if (!isDuplicateKeyError(error) || attempt >= ID_ATTEMPTS) {
					throw error;
				}
				// Another request of the same sending can have been faster.
				const first = await stackOfSending(sendingId, user.id);
				if (first) {
					return c.json(toStackSummary(first), 200);
				}
			}
		}
	}
);

const directoryQuery = z.object({
	// The page after one that ended with a stack changed at this time.
	before: z.iso.datetime().optional(),
});

stacks.get("/", zValidator("query", directoryQuery), async (c) => {
	const { before } = c.req.valid("query");
	const directory = await readStackDirectory(
		before ? new Date(before) : undefined
	);
	// The same for every reader: nothing in it depends on who asks.
	c.header("Cache-Control", "public, max-age=60");
	return c.json(directory);
});

stacks.get("/mine", requireUserMiddleware(), async (c) => {
	const user = c.get("user") as { id: string };
	const { SharedStack } = await import("@updatenight/db");
	const rows = (await SharedStack.find({ ownerId: user.id })
		.sort({ updatedAt: -1 })
		.limit(SHARED_STACK_MAX_PER_OWNER)
		.lean()) as unknown as StoredStack[];
	return c.json({ items: rows.map(toStackSummary) });
});

stacks.get("/:id", async (c) => {
	const stack = await readSharedStack(
		c.req.param("id"),
		c.get("user")?.id ?? null
	);
	if (!stack) {
		return c.json(NOT_FOUND, 404);
	}
	// The answer says whether the stack is the reader's own, so it is never
	// kept by a shared cache.
	c.header("Cache-Control", "private, no-store");
	return c.json(stack);
});

stacks.patch(
	"/:id",
	requireUserMiddleware(),
	zValidator("json", sharedStackUpdate),
	async (c) => {
		const user = c.get("user") as { id: string };
		const input = c.req.valid("json");
		const found = await ownStack(c.req.param("id"), user.id);
		if ("refusal" in found) {
			return c.json(found.refusal, found.status);
		}
		if (await overStackBudget(user.id)) {
			return c.json(TOO_MANY_WRITES, 429);
		}
		const change: Partial<
			Pick<StoredStack, "description" | "items" | "listed" | "title">
		> = {};
		if (input.listed !== undefined) {
			change.listed = input.listed;
		}
		if (input.title !== undefined) {
			change.title = input.title;
		}
		if (input.description !== undefined) {
			change.description = input.description;
		}
		if (input.items) {
			const items = await stackItemsFor(input.items);
			if (items.length === 0) {
				return c.json(NOTHING_LISTED, 400);
			}
			change.items = items;
		}
		const { SharedStack } = await import("@updatenight/db");
		const updated = await SharedStack.findOneAndUpdate(
			{ publicId: found.stack.publicId, ownerId: user.id },
			{ $set: change },
			{ new: true }
		).lean<StoredStack | null>();
		if (!updated) {
			return c.json(NOT_FOUND, 404);
		}
		return c.json(toStackSummary(updated));
	}
);

stacks.delete("/:id", requireUserMiddleware(), async (c) => {
	const user = c.get("user") as { id: string };
	const found = await ownStack(c.req.param("id"), user.id);
	if ("refusal" in found) {
		return c.json(found.refusal, found.status);
	}
	const { SharedStack } = await import("@updatenight/db");
	await SharedStack.deleteOne({
		publicId: found.stack.publicId,
		ownerId: user.id,
	});
	return c.json({ ok: true });
});

export { stacks };
