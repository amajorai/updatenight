import { zValidator } from "@hono/zod-validator";
import type { TodoItemRecord } from "@updatenight/db";
import { isObjectId } from "@updatenight/db/object-id";
import {
	normalizeTodoText,
	TODO_MAX_LENGTH,
	TODO_MAX_OPEN,
} from "@updatenight/types/todos";
import { type Context, Hono } from "hono";
import { z } from "zod";
import {
	switchTodoGithubOff,
	switchTodoGithubOn,
	todoGithubOn,
	todoGithubState,
} from "../lib/todo-github.ts";
import {
	donePage,
	entriesOf,
	listed,
	ownsProject,
	readableProfile,
	todoList,
} from "../lib/todo-list.ts";
import { requireUserMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";
import { overWriteBudget, TOO_MANY_WRITES } from "./community-write-budget.ts";

/**
 * Public todo lists: anyone reads the list of a public profile, and only its
 * owner adds, changes, ticks and removes items. Items imported from GitHub
 * keep GitHub's words and date; their owner can link them to a project or
 * remove them.
 */

/** Longest text a request may carry before spaces are cleaned up. */
const RAW_MAX = 2000;

const textSchema = z
	.string()
	.max(RAW_MAX)
	.transform(normalizeTodoText)
	.pipe(z.string().min(1).max(TODO_MAX_LENGTH));
const projectSchema = z.string().max(64).nullable();

const addSchema = z.object({
	projectId: projectSchema.optional(),
	text: textSchema,
});
const changeSchema = z
	.object({
		done: z.boolean().optional(),
		projectId: projectSchema.optional(),
		text: textSchema.optional(),
	})
	.refine((change) => Object.values(change).some((v) => v !== undefined));
const githubSchema = z.object({
	enabled: z.boolean(),
	removeImported: z.boolean().default(false),
});

const NOT_FOUND = { error: "Todo not found." } as const;
const NO_PROJECT = { error: "That project is not one of yours." } as const;
const FULL = {
	error: `You have ${TODO_MAX_OPEN} open todos. Finish or delete some first.`,
} as const;

const todos = new Hono<AppEnv>();

/** A member's answer is theirs alone: a shared cache must not keep it. */
function noSharedCache(c: Context<AppEnv>) {
	if (c.get("user")) {
		c.header("Cache-Control", "private, no-store");
	}
}

async function isFull(userId: string): Promise<boolean> {
	const { TodoItem } = await import("@updatenight/db");
	const open = await TodoItem.countDocuments({
		...listed(userId),
		doneAt: null,
	});
	return open >= TODO_MAX_OPEN;
}

todos.get("/people/:handle", async (c) => {
	const viewerId = c.get("user")?.id;
	const profile = await readableProfile(c.req.param("handle"), viewerId);
	if (!profile) {
		return c.json({ error: "Profile not found." }, 404);
	}
	noSharedCache(c);
	return c.json(await todoList(profile.userId, viewerId));
});

// Older finished items, a page at a time.
todos.get(
	"/people/:handle/done",
	zValidator("query", z.object({ cursor: z.string().max(64) })),
	async (c) => {
		const viewerId = c.get("user")?.id;
		const profile = await readableProfile(c.req.param("handle"), viewerId);
		if (!profile) {
			return c.json({ error: "Profile not found." }, 404);
		}
		const { cursor } = c.req.valid("query");
		const page = await donePage(profile.userId, viewerId, cursor);
		if (!page) {
			return c.json({ error: "Invalid cursor." }, 400);
		}
		noSharedCache(c);
		return c.json(page);
	}
);

todos.post(
	"/",
	requireUserMiddleware(),
	zValidator("json", addSchema),
	async (c) => {
		const user = c.get("user");
		if (!user) {
			return c.json({ error: "Unauthorized" }, 401);
		}
		const { projectId = null, text } = c.req.valid("json");
		const { BuilderProfile, TodoItem } = await import("@updatenight/db");
		if (!(await BuilderProfile.exists({ userId: user.id }))) {
			return c.json({ error: "Set up your profile first." }, 409);
		}
		if (projectId && !(await ownsProject(user.id, projectId))) {
			return c.json(NO_PROJECT, 404);
		}
		if (await overWriteBudget("todo", user.id)) {
			return c.json(TOO_MANY_WRITES, 429);
		}
		if (await isFull(user.id)) {
			return c.json(FULL, 409);
		}
		const created = await TodoItem.create({
			projectId,
			source: "manual",
			text,
			userId: user.id,
		});
		const [todo] = await entriesOf(user.id, [
			created.toObject() as TodoItemRecord,
		]);
		return c.json({ todo }, 201);
	}
);

// The switch for the GitHub import. Turning it off always works; turning it
// on needs the import to be on here and GitHub to be linked.
todos.put(
	"/github",
	requireUserMiddleware(),
	zValidator("json", githubSchema),
	async (c) => {
		const user = c.get("user");
		if (!user) {
			return c.json({ error: "Unauthorized" }, 401);
		}
		const { enabled, removeImported } = c.req.valid("json");
		if (enabled && !todoGithubOn(process.env)) {
			return c.json({ error: "Not found" }, 404);
		}
		if (await overWriteBudget("todo", user.id)) {
			return c.json(TOO_MANY_WRITES, 429);
		}
		if (!enabled) {
			await switchTodoGithubOff(user.id, removeImported);
		} else if (!(await switchTodoGithubOn(user.id))) {
			return c.json(
				{ error: "Add GitHub as a sign-in method on your account first." },
				409
			);
		}
		return c.json({ github: await todoGithubState(user.id) });
	}
);

todos.patch(
	"/:todoId",
	requireUserMiddleware(),
	zValidator("json", changeSchema),
	async (c) => {
		const user = c.get("user");
		const todoId = c.req.param("todoId");
		if (!(user && isObjectId(todoId))) {
			return c.json(NOT_FOUND, 404);
		}
		const { done, projectId, text } = c.req.valid("json");
		const { TodoItem } = await import("@updatenight/db");
		const mine = { ...listed(user.id), _id: todoId };
		const item = await TodoItem.findOne(mine).lean<TodoItemRecord | null>();
		if (!item) {
			return c.json(NOT_FOUND, 404);
		}
		if (
			item.source === "github" &&
			(text !== undefined || done !== undefined)
		) {
			return c.json(
				{ error: "An item from GitHub keeps its title and date." },
				409
			);
		}
		if (projectId && !(await ownsProject(user.id, projectId))) {
			return c.json(NO_PROJECT, 404);
		}
		if (await overWriteBudget("todo", user.id)) {
			return c.json(TOO_MANY_WRITES, 429);
		}
		const change: Record<string, unknown> = {};
		if (text !== undefined) {
			change.text = text;
		}
		if (projectId !== undefined) {
			change.projectId = projectId;
		}
		// Ticking a finished item again keeps the date it was finished.
		if (done === true && !item.doneAt) {
			change.doneAt = new Date();
		}
		if (done === false && item.doneAt) {
			if (await isFull(user.id)) {
				return c.json(FULL, 409);
			}
			change.doneAt = null;
		}
		const saved = await TodoItem.findOneAndUpdate(
			mine,
			{ $set: change },
			{ new: true }
		).lean<TodoItemRecord | null>();
		if (!saved) {
			return c.json(NOT_FOUND, 404);
		}
		const [todo] = await entriesOf(user.id, [saved]);
		return c.json({ todo });
	}
);

todos.delete("/:todoId", requireUserMiddleware(), async (c) => {
	const user = c.get("user");
	const todoId = c.req.param("todoId");
	if (!(user && isObjectId(todoId))) {
		return c.json(NOT_FOUND, 404);
	}
	if (await overWriteBudget("todo", user.id)) {
		return c.json(TOO_MANY_WRITES, 429);
	}
	const { TodoItem } = await import("@updatenight/db");
	const mine = { ...listed(user.id), _id: todoId };
	const typed = await TodoItem.deleteOne({
		$and: [mine, { source: "manual" }],
	});
	if (typed.deletedCount > 0) {
		return c.json({ ok: true });
	}
	// An imported item leaves only its key, so the next sync, which reads the
	// last hours again, does not bring it back.
	const imported = await TodoItem.updateOne(
		{ $and: [mine, { source: "github" }] },
		{
			$set: { projectId: null, removedAt: new Date(), text: "" },
			$unset: { sourceRepo: "", sourceRepoId: "", sourceUrl: "" },
		}
	);
	return imported.matchedCount > 0
		? c.json({ ok: true })
		: c.json(NOT_FOUND, 404);
});

export { todos };
