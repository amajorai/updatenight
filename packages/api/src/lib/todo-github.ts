import type { TodoGithubRecord } from "@updatenight/db";
import { isDuplicateKeyError } from "@updatenight/db/duplicate-key";
import type { TodoGithubState } from "@updatenight/types/todos";

/**
 * The owner's switch "Add my closed issues and merged pull requests". The
 * GitHub account is the one their GitHub sign-in proved, by its account id,
 * never a name they typed. Only this choice and that id are stored: the sync
 * (todo-github-sync.ts) reads with the server's own public-only token.
 */

/** The first look after switching on: nothing has happened before that. */
const FIRST_RUN_MS = 10 * 60 * 1000;
const GITHUB_ID = /^\d{1,20}$/;

type Settings = Record<string, string | undefined>;

/**
 * The import is offered only when its own switch is on, there is a token
 * that reads public repositories only, and people can sign in with GitHub.
 */
export function todoGithubOn(source: Settings): boolean {
	return (
		source.TODO_GITHUB_ENABLED?.trim() === "true" &&
		Boolean(source.GITHUB_PUBLIC_TOKEN?.trim()) &&
		Boolean(source.GITHUB_CLIENT_ID?.trim()) &&
		Boolean(source.GITHUB_CLIENT_SECRET?.trim())
	);
}

/** The ids of the GitHub accounts a member can sign in with. */
export async function linkedGithubIds(userId: string): Promise<string[]> {
	const { auth } = await import("@updatenight/auth");
	const { internalAdapter } = await auth.$context;
	const accounts = await internalAdapter.findAccounts(userId);
	return accounts
		.filter((account) => account.providerId === "github")
		.map((account) => String(account.accountId))
		.filter((id) => GITHUB_ID.test(id));
}

/** Where the owner's import stands, for their own list. */
export async function todoGithubState(
	userId: string
): Promise<TodoGithubState> {
	const { TodoGithub, TodoItem } = await import("@updatenight/db");
	const [settings, imported, ids] = await Promise.all([
		TodoGithub.findOne({ userId }).lean<TodoGithubRecord | null>(),
		TodoItem.countDocuments({
			hiddenAt: null,
			removedAt: null,
			repoHidden: { $ne: true },
			source: "github",
			userId,
		}),
		linkedGithubIds(userId),
	]);
	return {
		enabled: settings?.enabled ?? false,
		imported,
		lastSyncedAt: settings?.lastSyncedAt?.toISOString() ?? null,
		linked: ids.length > 0,
		unlinked: Boolean(settings?.unlinked),
	};
}

/**
 * Switches the import on from now. False when no GitHub account is linked.
 * Asking again while it is on keeps the moment it started.
 */
export async function switchTodoGithubOn(userId: string): Promise<boolean> {
	const ids = await linkedGithubIds(userId);
	const [githubId] = ids;
	if (!githubId) {
		return false;
	}
	const { TodoGithub } = await import("@updatenight/db");
	const current = await TodoGithub.findOne({
		userId,
	}).lean<TodoGithubRecord | null>();
	if (current?.enabled && ids.includes(current.githubId ?? "")) {
		return true;
	}
	const now = new Date();
	const start = {
		$set: {
			behindFrom: null,
			behindSince: null,
			enabled: true,
			enabledAt: now,
			githubId,
			lastSyncedAt: null,
			nextRunAt: new Date(now.getTime() + FIRST_RUN_MS),
			unlinked: false,
		},
	};
	try {
		await TodoGithub.updateOne({ userId }, start, { upsert: true });
	} catch (error) {
		// Two clicks raced to make the record: the other one switched it on.
		if (!isDuplicateKeyError(error)) {
			throw error;
		}
	}
	return true;
}

/**
 * Stops the import, and takes the imported items off the list when asked.
 * Kept items stay, but a repository that turns private still loses its own.
 */
export async function switchTodoGithubOff(
	userId: string,
	removeImported: boolean
): Promise<void> {
	const { TodoGithub, TodoItem } = await import("@updatenight/db");
	await TodoGithub.updateOne(
		{ userId },
		{
			$set: {
				enabled: false,
				unlinked: false,
				...(removeImported ? { nextRunAt: null } : {}),
			},
		}
	);
	if (removeImported) {
		await TodoItem.deleteMany({ source: "github", userId });
	}
}
