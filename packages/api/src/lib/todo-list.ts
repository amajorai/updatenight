import type {
	BuilderProfileRecord,
	ShowcaseProjectRecord,
	TodoItemRecord,
} from "@updatenight/db";
import { isObjectId } from "@updatenight/db/object-id";
import {
	TODO_DONE_PAGE,
	TODO_MAX_OPEN,
	type TodoDonePage,
	type TodoEntry,
	type TodoListResult,
	type TodoProject,
} from "@updatenight/types/todos";
import mongoose from "mongoose";
import { todoGithubOn, todoGithubState } from "./todo-github.ts";

/** Reads of a member's public todo list, shared by the routes. */

/** The owner's projects the picker offers. */
const PROJECTS_MAX = 100;
const CURSOR = /^(\d{1,15})_([0-9a-f]{24})$/;

/**
 * The items of a member that are on their list. While the GitHub import is
 * off on this server nothing checks that a repository is still public, so
 * the imported items wait too.
 */
export function listed(userId: string) {
	return {
		hiddenAt: null,
		removedAt: null,
		repoHidden: { $ne: true },
		userId,
		...(todoGithubOn(process.env) ? {} : { source: "manual" }),
	};
}

/**
 * The profile whose list this viewer may read: a public one, or their own
 * while it is hidden, as on the profile page.
 */
export async function readableProfile(
	handle: string,
	viewerId: string | undefined
): Promise<{ own: boolean; userId: string } | null> {
	const { BuilderProfile } = await import("@updatenight/db");
	const profile = await BuilderProfile.findOne({
		handle: handle.toLowerCase(),
	})
		.select("isPublic userId")
		.lean<Pick<BuilderProfileRecord, "isPublic" | "userId"> | null>();
	if (!profile) {
		return null;
	}
	const own = Boolean(viewerId) && profile.userId === viewerId;
	return profile.isPublic || own ? { own, userId: profile.userId } : null;
}

/** Whether the member has this project and it is not hidden. */
export async function ownsProject(
	userId: string,
	projectId: string
): Promise<boolean> {
	if (!isObjectId(projectId)) {
		return false;
	}
	const { ShowcaseProject } = await import("@updatenight/db");
	return Boolean(
		await ShowcaseProject.exists({
			_id: projectId,
			ownerId: userId,
			status: "published",
		})
	);
}

type ProjectRow = Pick<ShowcaseProjectRecord, "_id" | "title">;

const projectShape = (project: ProjectRow): TodoProject => ({
	id: project._id.toString(),
	title: project.title,
});

/** The items as the page takes them, each with its project when it is shown. */
export async function entriesOf(
	userId: string,
	items: TodoItemRecord[]
): Promise<TodoEntry[]> {
	const ids = new Set<string>();
	for (const { projectId } of items) {
		if (projectId) {
			ids.add(projectId);
		}
	}
	const projects = new Map<string, TodoProject>();
	if (ids.size > 0) {
		const { ShowcaseProject } = await import("@updatenight/db");
		const rows = await ShowcaseProject.find({
			_id: { $in: [...ids] },
			ownerId: userId,
			status: "published",
		})
			.select("title")
			.lean<ProjectRow[]>();
		for (const row of rows) {
			projects.set(row._id.toString(), projectShape(row));
		}
	}
	return items.map((item) => ({
		createdAt: new Date(item.createdAt).toISOString(),
		doneAt: item.doneAt ? new Date(item.doneAt).toISOString() : null,
		github:
			item.source === "github" &&
			item.sourceKind &&
			item.sourceRepo &&
			item.sourceUrl
				? {
						kind: item.sourceKind,
						repo: item.sourceRepo,
						url: item.sourceUrl,
					}
				: null,
		id: item._id.toString(),
		project: projects.get(item.projectId ?? "") ?? null,
		text: item.text,
	}));
}

/** Leaves out what this viewer reported, as the feeds do. */
async function notReportedBy(viewerId: string | undefined) {
	if (!viewerId) {
		return {};
	}
	const { Report } = await import("@updatenight/db");
	const ids = (await Report.distinct("targetId", {
		reporterId: viewerId,
		targetType: "todo",
	})) as string[];
	const reported = ids.filter(isObjectId);
	return reported.length > 0
		? {
				_id: {
					$nin: reported.map((id) => new mongoose.Types.ObjectId(id)),
				},
			}
		: {};
}

/** The items finished before `cursor`, or null for a cursor that is wrong. */
function before(cursor: string | undefined) {
	if (!cursor) {
		return {};
	}
	const match = CURSOR.exec(cursor);
	if (!match) {
		return null;
	}
	const doneAt = new Date(Number(match[1]));
	return {
		$or: [{ doneAt: { $lt: doneAt } }, { _id: { $lt: match[2] }, doneAt }],
	};
}

/** One page of finished items, latest first; null for a wrong cursor. */
export async function donePage(
	userId: string,
	viewerId: string | undefined,
	cursor?: string
): Promise<TodoDonePage | null> {
	const older = before(cursor);
	if (!older) {
		return null;
	}
	const { TodoItem } = await import("@updatenight/db");
	const rows = await TodoItem.find({
		$and: [
			{ ...listed(userId), doneAt: { $ne: null } },
			older,
			await notReportedBy(viewerId),
		],
	})
		.sort({ doneAt: -1, _id: -1 })
		.limit(TODO_DONE_PAGE + 1)
		.lean<TodoItemRecord[]>();
	const page = rows.slice(0, TODO_DONE_PAGE);
	const last = page.at(-1);
	return {
		done: await entriesOf(userId, page),
		nextCursor:
			rows.length > page.length && last?.doneAt
				? `${new Date(last.doneAt).getTime()}_${last._id.toString()}`
				: null,
	};
}

async function projectChoices(userId: string): Promise<TodoProject[]> {
	const { ShowcaseProject } = await import("@updatenight/db");
	const rows = await ShowcaseProject.find({
		ownerId: userId,
		status: "published",
	})
		.sort({ createdAt: -1 })
		.limit(PROJECTS_MAX)
		.select("title")
		.lean<ProjectRow[]>();
	return rows.map(projectShape);
}

/** The whole list as the profile shows it. */
export async function todoList(
	userId: string,
	viewerId: string | undefined
): Promise<TodoListResult> {
	const own = viewerId === userId;
	const { TodoItem } = await import("@updatenight/db");
	const shown = listed(userId);
	const [openRows, page, openCount, doneCount, projects, github] =
		await Promise.all([
			notReportedBy(viewerId).then((unreported) =>
				TodoItem.find({ $and: [{ ...shown, doneAt: null }, unreported] })
					.sort({ createdAt: -1, _id: -1 })
					.limit(TODO_MAX_OPEN)
					.lean<TodoItemRecord[]>()
			),
			donePage(userId, viewerId),
			TodoItem.countDocuments({ ...shown, doneAt: null }),
			TodoItem.countDocuments({ ...shown, doneAt: { $ne: null } }),
			own ? projectChoices(userId) : [],
			own && todoGithubOn(process.env) ? todoGithubState(userId) : null,
		]);
	return {
		counts: { done: doneCount, open: openCount },
		done: page?.done ?? [],
		github,
		nextCursor: page?.nextCursor ?? null,
		open: await entriesOf(userId, openRows),
		own,
		projects,
	};
}
