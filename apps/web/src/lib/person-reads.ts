import "server-only";
import type { FollowState, PublicPersonResult } from "@updatenight/types";
import type { TodoListResult } from "@updatenight/types/todos";
import { cache } from "react";
import { isNotFoundError } from "./api-error";
import { followApiPath } from "./follows";
import { serverFetch } from "./server-api";
import type { PublicUsage } from "./usage";
import { isUsageSyncOn } from "./usage-server";

// One read per visit: the tab title and the page share it. Null only when there
// is no such person; any other failure shows the error screen.
export const getPerson = cache(
	async (handle: string): Promise<PublicPersonResult | null> => {
		try {
			return await serverFetch<PublicPersonResult>(
				`/api/community/people/${encodeURIComponent(handle)}`
			);
		} catch (error) {
			if (isNotFoundError(error)) {
				return null;
			}
			throw error;
		}
	}
);

/**
 * Their token usage, or null when they do not share it (the API's 404) or
 * usage sync is switched off.
 */
export async function getUsage(handle: string): Promise<PublicUsage | null> {
	if (!isUsageSyncOn()) {
		return null;
	}
	try {
		return await serverFetch<PublicUsage>(
			`/api/usage/users/${encodeURIComponent(handle)}`
		);
	} catch {
		return null;
	}
}

/** Their follower and following counts, null when they could not load. */
export async function getFollows(handle: string): Promise<FollowState | null> {
	try {
		return await serverFetch<FollowState>(followApiPath("person", handle));
	} catch {
		return null;
	}
}

/** Their public todos, null when they could not load. */
export async function getTodos(handle: string): Promise<TodoListResult | null> {
	try {
		return await serverFetch<TodoListResult>(
			`/api/todos/people/${encodeURIComponent(handle)}`
		);
	} catch {
		return null;
	}
}
