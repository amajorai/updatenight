/**
 * The activity log of the agent popup: reading a page of it and grouping it
 * by day. Pure, like agent-actions.ts, and tested with it
 * (agent-actions.test.ts).
 */

import {
	ACTION_KINDS,
	type ActionKind,
	isoDate,
	isRecord,
	text,
} from "./agent-actions";

export interface ActivityItem {
	createdAt: string;
	id: string;
	kind: ActionKind;
	summary: string;
	undo: boolean;
	undone: boolean;
}

export interface ActivityPage {
	items: ActivityItem[];
	nextCursor: string | null;
}

function parseActivityItem(value: unknown): ActivityItem | null {
	if (!isRecord(value)) {
		return null;
	}
	const id = text(value.id ?? value._id)?.trim();
	const summary = text(value.summary ?? value.sentence ?? value.title)?.trim();
	const createdAt = isoDate(value.createdAt ?? value.at);
	const kind = value.kind;
	if (!(id && summary && createdAt)) {
		return null;
	}
	return {
		createdAt,
		id,
		kind: (ACTION_KINDS as readonly unknown[]).includes(kind)
			? (kind as ActionKind)
			: "update",
		summary,
		undo:
			value.canUndo === true || value.undo === true || value.undoable === true,
		undone: value.undone === true || isoDate(value.undoneAt) !== null,
	};
}

/** GET /api/agent/activity; an array or `{ items, nextCursor }` both read. */
export function parseActivityPage(value: unknown): ActivityPage {
	const rows = isRecord(value) ? value.items : value;
	const list: unknown[] = Array.isArray(rows) ? rows : [];
	const cursor = isRecord(value) ? text(value.nextCursor ?? value.cursor) : "";
	return {
		items: list
			.map(parseActivityItem)
			.filter((item): item is ActivityItem => item !== null),
		nextCursor: cursor ? cursor : null,
	};
}

export interface ActivityGroup {
	items: ActivityItem[];
	label: "Today" | "Earlier";
}

function sameDay(a: Date, b: Date): boolean {
	return (
		a.getFullYear() === b.getFullYear() &&
		a.getMonth() === b.getMonth() &&
		a.getDate() === b.getDate()
	);
}

/** Newest first, in Today and Earlier; empty groups are left out. */
export function groupActivity(
	items: ActivityItem[],
	now: number
): ActivityGroup[] {
	const today = new Date(now);
	const sorted = [...items].sort(
		(a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
	);
	const groups: ActivityGroup[] = [
		{
			label: "Today",
			items: sorted.filter((item) => sameDay(new Date(item.createdAt), today)),
		},
		{
			label: "Earlier",
			items: sorted.filter((item) => !sameDay(new Date(item.createdAt), today)),
		},
	];
	return groups.filter((group) => group.items.length > 0);
}
