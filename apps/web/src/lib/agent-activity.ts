import {
	browserTimeZone,
	formatTime,
	zonedDayKey,
	zonedDaysBetween,
} from "@updatenight/ui/lib/time-zone";
import { isRecord } from "./is-record";

export const MAX_AGENT_ACTIVITY_ITEMS = 50;
export const MAX_AGENT_ACTIVITY_TITLE_LENGTH = 80;

export type AgentActivityOutcome =
	| { kind: "working" }
	| { completedAt: string; kind: "completed" }
	| {
			finishedAt: string;
			kind: "failed";
			reason: "request-failed" | "stopped";
	  };

export interface AgentActivityItem {
	id: string;
	outcome: AgentActivityOutcome;
	startedAt: string;
	title: string;
}

export type AgentActivityCompletion =
	| { kind: "completed" }
	| { kind: "failed"; reason: "request-failed" | "stopped" };

export interface AgentActivityGroup {
	items: AgentActivityItem[];
	label: string;
}

export function getAgentActivityStorageKey(agentId: string): string {
	return `updatenight:agent-activity:v1:${agentId}`;
}

export function summarizeAgentPrompt(prompt: string): string {
	const normalized = prompt.trim().replace(/\s+/g, " ");
	if (!normalized) {
		return "New request";
	}
	if (normalized.length <= MAX_AGENT_ACTIVITY_TITLE_LENGTH) {
		return normalized;
	}
	return `${normalized.slice(0, MAX_AGENT_ACTIVITY_TITLE_LENGTH - 1).trimEnd()}…`;
}

export function createAgentActivityItem(
	id: string,
	title: string,
	startedAt: string
): AgentActivityItem {
	return {
		id,
		outcome: { kind: "working" },
		startedAt,
		title: summarizeAgentPrompt(title),
	};
}

export function addAgentActivityItem(
	items: AgentActivityItem[],
	item: AgentActivityItem
): AgentActivityItem[] {
	return [item, ...items].slice(0, MAX_AGENT_ACTIVITY_ITEMS);
}

export function completeAgentActivityItem(
	items: AgentActivityItem[],
	id: string,
	finishedAt: string,
	completion: AgentActivityCompletion
): AgentActivityItem[] {
	return items.map((item) => {
		if (item.id !== id || item.outcome.kind !== "working") {
			return item;
		}

		if (completion.kind === "completed") {
			return {
				...item,
				outcome: { completedAt: finishedAt, kind: "completed" },
			};
		}

		return {
			...item,
			outcome: {
				finishedAt,
				kind: "failed",
				reason: completion.reason,
			},
		};
	});
}

export function parseAgentActivity(raw: string | null): AgentActivityItem[] {
	if (raw === null) {
		return [];
	}

	try {
		const parsed: unknown = JSON.parse(raw);
		if (!Array.isArray(parsed)) {
			return [];
		}

		const items: AgentActivityItem[] = [];
		const seenIds = new Set<string>();
		for (const candidate of parsed) {
			const item = parseAgentActivityCandidate(candidate);
			if (!item || seenIds.has(item.id)) {
				continue;
			}
			seenIds.add(item.id);
			items.push(item);
		}

		return items
			.toSorted(
				(left, right) =>
					Date.parse(right.startedAt) - Date.parse(left.startedAt)
			)
			.slice(0, MAX_AGENT_ACTIVITY_ITEMS);
	} catch {
		return [];
	}
}

export function groupAgentActivityByDay(
	items: AgentActivityItem[],
	now = new Date(),
	zone = browserTimeZone()
): AgentActivityGroup[] {
	const groups = new Map<string, AgentActivityItem[]>();

	for (const item of items) {
		const label = dayLabel(item.startedAt, now, zone);
		const groupItems = groups.get(label) ?? [];
		groupItems.push(item);
		groups.set(label, groupItems);
	}

	return Array.from(groups, ([label, groupItems]) => ({
		items: groupItems,
		label,
	}));
}

function parseAgentActivityCandidate(
	candidate: unknown
): AgentActivityItem | null {
	if (!isRecord(candidate)) {
		return null;
	}
	const { id, outcome, startedAt, title } = candidate;
	if (
		typeof id !== "string" ||
		id.length === 0 ||
		id.length > 100 ||
		typeof title !== "string" ||
		title.length === 0 ||
		title.length > MAX_AGENT_ACTIVITY_TITLE_LENGTH ||
		!isTimestamp(startedAt) ||
		!isRecord(outcome)
	) {
		return null;
	}

	if (outcome.kind === "working") {
		return { id, outcome: { kind: "working" }, startedAt, title };
	}

	if (outcome.kind === "completed" && isTimestamp(outcome.completedAt)) {
		return {
			id,
			outcome: { completedAt: outcome.completedAt, kind: "completed" },
			startedAt,
			title,
		};
	}

	if (
		outcome.kind === "failed" &&
		isTimestamp(outcome.finishedAt) &&
		(outcome.reason === "request-failed" || outcome.reason === "stopped")
	) {
		return {
			id,
			outcome: {
				finishedAt: outcome.finishedAt,
				kind: "failed",
				reason: outcome.reason,
			},
			startedAt,
			title,
		};
	}

	return null;
}

function isTimestamp(value: unknown): value is string {
	return typeof value === "string" && Number.isFinite(Date.parse(value));
}

/** "Today", "Yesterday", "12 Dec" or "12 Dec 2025", by the days of a zone. */
function dayLabel(startedAt: string, now: Date, zone: string): string {
	const days = zonedDaysBetween(startedAt, now, zone);
	if (days === 0) {
		return "Today";
	}
	if (days === 1) {
		return "Yesterday";
	}
	const sameYear =
		zonedDayKey(startedAt, zone).slice(0, 4) ===
		zonedDayKey(now, zone).slice(0, 4);
	return formatTime(startedAt, sameYear ? "shortDate" : "date", zone);
}
