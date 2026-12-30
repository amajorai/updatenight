import type { TodoGithubRecord } from "@updatenight/db";
import { isDuplicateKeyError } from "@updatenight/db/duplicate-key";
import { linkedGithubIds } from "./todo-github.ts";
import {
	type GithubDone,
	TodoGithubLimitError,
	type TodoGithubReader,
	todoGithubReader,
} from "./todo-github-read.ts";

/**
 * The todo import: turns the closed issues and merged pull requests of
 * members who switched it on into finished items of their list, and hides
 * imported items whose repository is no longer public. Each member is looked
 * at again after half an hour. A member is claimed before the work, so two
 * servers never do the same one, and each item has a unique key, so reading
 * the same hours twice adds nothing twice. A backlog too long for one run is
 * read on by the next ones. Nothing is posted to the feed.
 */

export const SYNC_EVERY_MS = 30 * 60 * 1000;
/** Members who switched it off but kept their items: repositories only. */
export const KEPT_CHECK_EVERY_MS = 6 * 60 * 60 * 1000;
/** Hours read again each time: GitHub's search runs a little behind. */
export const OVERLAP_MS = 2 * 60 * 60 * 1000;

export interface TodoSyncDeps {
	github: TodoGithubReader;
	/** The GitHub account ids the member can sign in with now. */
	linkedIds: (userId: string) => Promise<string[]>;
	log: (line: string) => void;
	now: () => Date;
}

export interface TodoSyncStats {
	checked: number;
	failed: number;
	imported: number;
	limited: boolean;
}

type Row = Pick<
	TodoGithubRecord,
	| "behindFrom"
	| "behindSince"
	| "enabled"
	| "enabledAt"
	| "githubId"
	| "lastSyncedAt"
	| "nextRunAt"
	| "userId"
>;

/** The switch exactly as this run found it. */
function stillOn(row: Row) {
	return {
		enabled: true,
		enabledAt: row.enabledAt,
		githubId: row.githubId,
		userId: row.userId,
	};
}

/** Where to read from: never before the moment it was switched on. */
export function readFrom(enabledAt: Date, lastSyncedAt: Date | null): Date {
	const from = (lastSyncedAt?.getTime() ?? 0) - OVERLAP_MS;
	return new Date(Math.max(enabledAt.getTime(), from));
}

/** Adds one finished item. False when the list has or had it already. */
async function addDone(userId: string, item: GithubDone): Promise<boolean> {
	const { TodoItem } = await import("@updatenight/db");
	try {
		const result = await TodoItem.updateOne(
			{ sourceKey: item.key, userId },
			{
				$setOnInsert: {
					doneAt: item.doneAt,
					hiddenAt: null,
					projectId: null,
					removedAt: null,
					repoHidden: false,
					source: "github",
					sourceKind: item.kind,
					sourceRepo: item.repo,
					sourceRepoId: item.repoId,
					sourceUrl: item.url,
					text: item.title,
				},
			},
			{ upsert: true }
		);
		return result.upsertedCount > 0;
	} catch (error) {
		if (isDuplicateKeyError(error)) {
			return false;
		}
		throw error;
	}
}

async function importDone(row: Row, deps: TodoSyncDeps): Promise<number> {
	const { TodoGithub, TodoItem } = await import("@updatenight/db");
	if (!(row.enabledAt && row.githubId)) {
		return 0;
	}
	const startedAt = deps.now();
	// While behind, the start stays where the backlog began.
	const since =
		row.behindSince ?? readFrom(row.enabledAt, row.lastSyncedAt ?? null);
	const done = await deps.github.doneSince(
		row.githubId,
		since,
		row.behindFrom ?? null
	);
	if (!(done && (await TodoGithub.exists(stillOn(row))))) {
		return 0;
	}
	const added: string[] = [];
	for (const item of done.items) {
		if (await addDone(row.userId, item)) {
			added.push(item.key);
		}
	}
	const kept = await TodoGithub.updateOne(stillOn(row), {
		$set: {
			behindFrom: done.readOnFrom,
			behindSince: done.readOnFrom ? since : null,
			lastSyncedAt: startedAt,
		},
	});
	if (kept.matchedCount === 0) {
		// Switched off while this ran: what this run added goes again.
		await TodoItem.deleteMany({
			sourceKey: { $in: added },
			userId: row.userId,
		});
		return 0;
	}
	return added.length;
}

/** Hides imported items of repositories that are not public, and back. */
async function checkRepos(row: Row, deps: TodoSyncDeps): Promise<boolean> {
	const { TodoItem } = await import("@updatenight/db");
	const imported = { removedAt: null, source: "github", userId: row.userId };
	const stored = (await TodoItem.distinct(
		"sourceRepoId",
		imported
	)) as unknown[];
	const repoIds = stored.filter((id): id is string => typeof id === "string");
	if (repoIds.length === 0) {
		return false;
	}
	const open = await deps.github.publicRepos(repoIds);
	const shut = repoIds.filter((id) => !open.has(id));
	await Promise.all([
		TodoItem.updateMany(
			{ ...imported, repoHidden: { $ne: true }, sourceRepoId: { $in: shut } },
			{ $set: { repoHidden: true } }
		),
		TodoItem.updateMany(
			{ ...imported, repoHidden: true, sourceRepoId: { $in: [...open] } },
			{ $set: { repoHidden: false } }
		),
	]);
	return true;
}

async function syncMember(row: Row, deps: TodoSyncDeps): Promise<number> {
	const { TodoGithub } = await import("@updatenight/db");
	let imported = 0;
	let on = row.enabled;
	if (on) {
		const ids = await deps.linkedIds(row.userId);
		if (ids.includes(row.githubId ?? "")) {
			imported = await importDone(row, deps);
		} else {
			// The proof is gone, so the import stops; the items stay.
			on = false;
			await TodoGithub.updateOne(stillOn(row), {
				$set: { enabled: false, unlinked: true },
			});
		}
	}
	const hasItems = await checkRepos(row, deps);
	if (!(on || hasItems)) {
		await TodoGithub.updateOne(
			{ enabled: false, userId: row.userId },
			{ $set: { nextRunAt: null } }
		);
	}
	return imported;
}

/** The members who are due, longest waiting first, up to `limit`. */
export async function syncDueTodos(
	deps: TodoSyncDeps,
	limit = 50
): Promise<TodoSyncStats> {
	const { TodoGithub } = await import("@updatenight/db");
	const stats = { checked: 0, failed: 0, imported: 0, limited: false };
	const due = await TodoGithub.find({ nextRunAt: { $lte: deps.now() } })
		.sort({ nextRunAt: 1 })
		.limit(limit)
		.lean<Row[]>();
	for (const row of due) {
		const wait = row.enabled ? SYNC_EVERY_MS : KEPT_CHECK_EVERY_MS;
		const claimed = await TodoGithub.updateOne(
			{ enabled: row.enabled, nextRunAt: row.nextRunAt, userId: row.userId },
			{ $set: { nextRunAt: new Date(deps.now().getTime() + wait) } }
		);
		if (claimed.matchedCount === 0) {
			continue;
		}
		stats.checked += 1;
		try {
			stats.imported += await syncMember(row, deps);
		} catch (error) {
			if (error instanceof TodoGithubLimitError) {
				// The next run reads the same hours again, so nothing is lost.
				stats.limited = true;
				break;
			}
			stats.failed += 1;
			deps.log(
				`one member failed: ${error instanceof Error ? error.message : String(error)}`
			);
		}
	}
	return stats;
}

export function liveTodoSyncDeps(
	source: Record<string, string | undefined>
): TodoSyncDeps {
	return {
		github: todoGithubReader(source.GITHUB_PUBLIC_TOKEN?.trim() ?? ""),
		linkedIds: linkedGithubIds,
		log: (line) => console.error(`[todos] ${line}`),
		now: () => new Date(),
	};
}
