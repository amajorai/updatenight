import type { BuilderProfileRecord, TodoItemRecord } from "@updatenight/db";
import { isObjectId } from "@updatenight/db/object-id";

/**
 * Reports of todo items: whether one can be reported, what the review shows
 * of it, and hiding it. A hidden item leaves its owner's list for everybody.
 */

/** The item exists and is on a list now. */
export async function isListedTodo(id: string): Promise<boolean> {
	if (!isObjectId(id)) {
		return false;
	}
	const { TodoItem } = await import("@updatenight/db");
	return Boolean(
		await TodoItem.exists({
			_id: id,
			hiddenAt: null,
			removedAt: null,
			repoHidden: { $ne: true },
		})
	);
}

/** Hides the item. False when it is gone; hiding twice changes nothing. */
export async function hideTodo(id: string): Promise<boolean> {
	if (!isObjectId(id)) {
		return false;
	}
	const { TodoItem } = await import("@updatenight/db");
	await TodoItem.updateOne(
		{ _id: id, hiddenAt: null },
		{ $set: { hiddenAt: new Date() } }
	);
	return Boolean(await TodoItem.exists({ _id: id }));
}

export interface TodoPreview {
	id: string;
	preview: {
		authorHandle: string;
		authorName: string;
		body: string;
		status: string;
	};
}

/** The reported items that still exist, with whose list they are on. */
export async function todoPreviews(ids: string[]): Promise<TodoPreview[]> {
	const { BuilderProfile, TodoItem } = await import("@updatenight/db");
	const items = await TodoItem.find({
		_id: { $in: ids },
		removedAt: null,
		repoHidden: { $ne: true },
	})
		.select("hiddenAt text userId")
		.lean<Pick<TodoItemRecord, "_id" | "hiddenAt" | "text" | "userId">[]>();
	const owners = await BuilderProfile.find({
		userId: { $in: [...new Set(items.map((item) => item.userId))] },
	})
		.select("displayName handle userId")
		.lean<Pick<BuilderProfileRecord, "displayName" | "handle" | "userId">[]>();
	const byUser = new Map(owners.map((owner) => [owner.userId, owner]));
	return items.flatMap((item) => {
		const owner = byUser.get(item.userId);
		return owner
			? [
					{
						id: item._id.toString(),
						preview: {
							authorHandle: owner.handle,
							authorName: owner.displayName,
							body: item.text,
							status: item.hiddenAt ? "hidden" : "published",
						},
					},
				]
			: [];
	});
}
