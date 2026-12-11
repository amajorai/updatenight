import {
	USAGE_TOOL_NAMES,
	USAGE_TOOLS,
	type UsageDayRow,
	type UsagePeriod,
	type UsageRank,
	type UsageTool,
	usageRowTokens,
} from "@updatenight/types/usage";
import { dayNumber, dayString, todayNumber } from "./usage-schemas.ts";

/**
 * The numbers the usage routes answer, worked out from stored rows. Pure, so
 * the summary, the streak and the leaderboard are tested without a database.
 */

/** Days in the daily series of a summary. */
export const USAGE_SERIES_DAYS = 90;
const TOP_MODELS = 8;
const TOP_PROJECTS = 8;

export interface UsageAmount {
	costUsd: number;
	tokens: number;
}

export interface UsageSummary {
	byModel: (UsageAmount & { model: string })[];
	byTool: (UsageAmount & { name: string; tool: UsageTool })[];
	daily: (UsageAmount & { day: string })[];
	firstDay: string | null;
	lastDay: string | null;
	/** Projects by spend; "" is work outside a named folder. */
	projects: (UsageAmount & { project: string })[];
	streak: { current: number; longest: number };
	totals: UsageAmount & {
		activeDays: number;
		cacheReadTokens: number;
		cacheWriteTokens: number;
		inputTokens: number;
		outputTokens: number;
	};
}

type Row = Pick<
	UsageDayRow,
	| "cacheReadTokens"
	| "cacheWriteTokens"
	| "costUsd"
	| "day"
	| "inputTokens"
	| "model"
	| "outputTokens"
	| "project"
	| "tool"
>;

/** Dollars rounded to the cent's hundredth, so sums do not drift. */
function money(value: number): number {
	return Math.round(value * 10_000) / 10_000;
}

function add(
	map: Map<string, UsageAmount>,
	key: string,
	tokens: number,
	cost: number
) {
	const seen = map.get(key) ?? { costUsd: 0, tokens: 0 };
	seen.tokens += tokens;
	seen.costUsd += cost;
	map.set(key, seen);
}

function ranked<K extends string>(
	map: Map<string, UsageAmount>,
	field: K,
	by: keyof UsageAmount
): (UsageAmount & Record<K, string>)[] {
	return [...map.entries()]
		.map(
			([key, amount]) =>
				({
					[field]: key,
					costUsd: money(amount.costUsd),
					tokens: amount.tokens,
				}) as UsageAmount & Record<K, string>
		)
		.toSorted((a, b) => b[by] - a[by] || a[field].localeCompare(b[field]));
}

/**
 * The current and the longest run of days in a row with any usage. The
 * current run counts while its last day is today or yesterday: days are the
 * owner's local days, so "today" is taken loosely around UTC.
 */
export function usageStreaks(
	days: Iterable<string>,
	today: number = todayNumber()
): { current: number; longest: number } {
	const numbers = [
		...new Set(
			[...days].map(dayNumber).filter((day): day is number => day !== null)
		),
	].toSorted((a, b) => a - b);
	let longest = 0;
	let run = 0;
	let previous: number | null = null;
	for (const day of numbers) {
		run = previous !== null && day === previous + 1 ? run + 1 : 1;
		longest = Math.max(longest, run);
		previous = day;
	}
	const last = numbers.at(-1);
	const current = last !== undefined && last >= today - 1 ? run : 0;
	return { current, longest };
}

/** The usage summary of one person from all their stored rows. */
export function summarizeUsage(
	rows: readonly Row[],
	today: number = todayNumber()
): UsageSummary {
	const byDay = new Map<string, UsageAmount>();
	const byTool = new Map<string, UsageAmount>();
	const byModel = new Map<string, UsageAmount>();
	const byProject = new Map<string, UsageAmount>();
	const totals = {
		activeDays: 0,
		cacheReadTokens: 0,
		cacheWriteTokens: 0,
		costUsd: 0,
		inputTokens: 0,
		outputTokens: 0,
		tokens: 0,
	};
	const activeDays = new Set<string>();
	for (const row of rows) {
		const tokens = usageRowTokens(row);
		totals.cacheReadTokens += row.cacheReadTokens;
		totals.cacheWriteTokens += row.cacheWriteTokens;
		totals.inputTokens += row.inputTokens;
		totals.outputTokens += row.outputTokens;
		totals.tokens += tokens;
		totals.costUsd += row.costUsd;
		if (tokens > 0 || row.costUsd > 0) {
			activeDays.add(row.day);
		}
		add(byDay, row.day, tokens, row.costUsd);
		add(byTool, row.tool, tokens, row.costUsd);
		add(byModel, row.model, tokens, row.costUsd);
		add(byProject, row.project, tokens, row.costUsd);
	}
	totals.activeDays = activeDays.size;
	totals.costUsd = money(totals.costUsd);

	const sortedDays = [...activeDays].toSorted();
	// The series ends today, or on a later local day the owner already sent.
	const lastNumber = dayNumber(sortedDays.at(-1) ?? "") ?? today;
	const end = Math.max(today, Math.min(lastNumber, today + 1));
	const daily = Array.from({ length: USAGE_SERIES_DAYS }, (_, index) => {
		const day = dayString(end - USAGE_SERIES_DAYS + 1 + index);
		const amount = byDay.get(day);
		return {
			costUsd: money(amount?.costUsd ?? 0),
			day,
			tokens: amount?.tokens ?? 0,
		};
	});

	return {
		byModel: ranked(byModel, "model", "tokens").slice(0, TOP_MODELS),
		byTool: ranked(byTool, "tool", "tokens").map((entry) => ({
			...entry,
			name: USAGE_TOOL_NAMES[entry.tool as UsageTool] ?? entry.tool,
			tool: entry.tool as UsageTool,
		})),
		daily,
		firstDay: sortedDays[0] ?? null,
		lastDay: sortedDays.at(-1) ?? null,
		projects: ranked(byProject, "project", "costUsd").slice(0, TOP_PROJECTS),
		streak: usageStreaks(activeDays, today),
		totals,
	};
}

/** The first day a leaderboard period counts, or null for all time. */
export function periodStart(
	period: UsagePeriod,
	today: number = todayNumber()
): string | null {
	if (period === "day") {
		return dayString(today);
	}
	if (period === "week") {
		return dayString(today - 6);
	}
	return null;
}

/** One person's sum for one tool in a period, as the database groups it. */
export interface UsageGroup {
	costUsd: number;
	tokens: number;
	tool: string;
	userId: string;
}

/** A person who chose to be on the leaderboard. */
export interface LeaderboardPerson {
	avatar: string | null;
	handle: string;
	name: string;
	userId: string;
}

export interface LeaderboardRow {
	avatar: string | null;
	costUsd: number;
	handle: string;
	name: string;
	rank: number;
	tokens: number;
	topTool: UsageTool;
	topToolName: string;
}

const isTool = (tool: string): tool is UsageTool =>
	(USAGE_TOOLS as readonly string[]).includes(tool);

/**
 * The ranked rows of a leaderboard. Only people in `people` can appear, even
 * when `groups` holds others; people with nothing to rank by are left out.
 */
export function rankLeaderboard(
	groups: readonly UsageGroup[],
	people: readonly LeaderboardPerson[],
	rank: UsageRank,
	limit: number
): LeaderboardRow[] {
	const byId = new Map(people.map((person) => [person.userId, person]));
	const sums = new Map<
		string,
		UsageAmount & { tools: Map<UsageTool, number> }
	>();
	for (const group of groups) {
		if (!(byId.has(group.userId) && isTool(group.tool))) {
			continue;
		}
		const sum = sums.get(group.userId) ?? {
			costUsd: 0,
			tokens: 0,
			tools: new Map<UsageTool, number>(),
		};
		sum.tokens += group.tokens;
		sum.costUsd += group.costUsd;
		sum.tools.set(group.tool, (sum.tools.get(group.tool) ?? 0) + group.tokens);
		sums.set(group.userId, sum);
	}
	const metric = rank === "spend" ? "costUsd" : "tokens";
	return [...sums.entries()]
		.filter(([, sum]) => sum[metric] > 0)
		.map(([userId, sum]) => {
			const person = byId.get(userId) as LeaderboardPerson;
			const [topTool] = [...sum.tools.entries()].toSorted(
				(a, b) => b[1] - a[1] || a[0].localeCompare(b[0])
			)[0] as [UsageTool, number];
			return {
				avatar: person.avatar,
				costUsd: money(sum.costUsd),
				handle: person.handle,
				name: person.name,
				rank: 0,
				tokens: sum.tokens,
				topTool,
				topToolName: USAGE_TOOL_NAMES[topTool],
			};
		})
		.toSorted(
			(a, b) => b[metric] - a[metric] || a.handle.localeCompare(b.handle)
		)
		.slice(0, limit)
		.map((row, index) => ({ ...row, rank: index + 1 }));
}
