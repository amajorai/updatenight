import {
	USAGE_TOOL_NAMES,
	type UsageDayRow,
	usageRowTokens,
} from "@updatenight/types/usage";
import { terminalText } from "../security.ts";
import { findModelPrice, PRICES_AS_OF } from "./prices.ts";

export const USAGE_GROUPINGS = ["day", "tool", "model", "project"] as const;
export type UsageGrouping = (typeof USAGE_GROUPINGS)[number];

/** Days the default report lists in its day table. */
export const DEFAULT_TABLE_DAYS = 14;
const TOP_PROJECTS = 10;
const BAR_WIDTH = 40;
const NAME_WIDTH = 28;
const COST_ROUNDING = 100;

export interface UsageGroup {
	cacheReadTokens: number;
	cacheWriteTokens: number;
	costUsd: number;
	inputTokens: number;
	readonly name: string;
	outputTokens: number;
	/** Tokens of models that have no price, so are not in costUsd. */
	unpricedTokens: number;
}

const groupName = (row: UsageDayRow, by: UsageGrouping): string => {
	switch (by) {
		case "day":
			return row.day;
		case "tool":
			return USAGE_TOOL_NAMES[row.tool];
		case "model":
			return row.model;
		default:
			return row.project;
	}
};

const emptyGroup = (name: string): UsageGroup => ({
	cacheReadTokens: 0,
	cacheWriteTokens: 0,
	costUsd: 0,
	inputTokens: 0,
	name,
	outputTokens: 0,
	unpricedTokens: 0,
});

const addRow = (group: UsageGroup, row: UsageDayRow): void => {
	group.inputTokens += row.inputTokens;
	group.outputTokens += row.outputTokens;
	group.cacheReadTokens += row.cacheReadTokens;
	group.cacheWriteTokens += row.cacheWriteTokens;
	group.costUsd += row.costUsd;
	if (!findModelPrice(row.model)) {
		group.unpricedTokens += usageRowTokens(row);
	}
};

/** All rows added up into one group. */
export const totalUsage = (rows: readonly UsageDayRow[]): UsageGroup => {
	const total = emptyGroup("Total");
	for (const row of rows) {
		addRow(total, row);
	}
	return total;
};

/**
 * Rows added up by one field. Days come newest first; everything else comes
 * with the most tokens first.
 */
export const groupUsage = (
	rows: readonly UsageDayRow[],
	by: UsageGrouping,
): UsageGroup[] => {
	const groups = new Map<string, UsageGroup>();
	for (const row of rows) {
		const name = groupName(row, by);
		let group = groups.get(name);
		if (!group) {
			group = emptyGroup(name);
			groups.set(name, group);
		}
		addRow(group, row);
	}
	return [...groups.values()].sort((a, b) =>
		by === "day"
			? b.name.localeCompare(a.name)
			: usageRowTokens(b) - usageRowTokens(a) || a.name.localeCompare(b.name),
	);
};

const COMPACT_UNITS = [
	[1e12, "T"],
	[1e9, "B"],
	[1e6, "M"],
	[1e3, "K"],
] as const;

/** A token count in a few characters: 950, 12.3K, 4.56M, 1.20B. */
export const formatTokens = (value: number): string => {
	for (const [size, unit] of COMPACT_UNITS) {
		if (value >= size) {
			const scaled = value / size;
			const digits = scaled >= 100 ? 0 : scaled >= 10 ? 1 : 2;
			return `${scaled.toFixed(digits)}${unit}`;
		}
	}
	return String(value);
};

/** US dollars with cents and thousands separators. */
export const formatUsd = (value: number): string =>
	`$${(Math.round(value * COST_ROUNDING) / COST_ROUNDING).toLocaleString(
		"en-US",
		{ maximumFractionDigits: 2, minimumFractionDigits: 2 },
	)}`;

const groupCost = (group: UsageGroup): string => {
	const tokens = usageRowTokens(group);
	if (tokens > 0 && group.unpricedTokens === tokens) {
		return "no price";
	}
	return group.unpricedTokens > 0
		? `${formatUsd(group.costUsd)}*`
		: formatUsd(group.costUsd);
};

const fitName = (name: string): string => {
	const clean = terminalText(name);
	return clean.length > NAME_WIDTH
		? `${clean.slice(0, NAME_WIDTH - 1)}~`
		: clean;
};

const TABLE_HEADINGS = [
	"TOKENS",
	"INPUT",
	"OUTPUT",
	"CACHE W",
	"CACHE R",
	"COST",
] as const;

/** A plain-text table of groups, numbers right-aligned. */
export const formatGroupTable = (
	heading: string,
	groups: readonly UsageGroup[],
): string[] => {
	const cells = groups.map((group) => [
		fitName(group.name),
		formatTokens(usageRowTokens(group)),
		formatTokens(group.inputTokens),
		formatTokens(group.outputTokens),
		formatTokens(group.cacheWriteTokens),
		formatTokens(group.cacheReadTokens),
		groupCost(group),
	]);
	const header = [heading.toUpperCase(), ...TABLE_HEADINGS];
	const widths = header.map((title, column) =>
		Math.max(title.length, ...cells.map((row) => row[column]?.length ?? 0)),
	);
	return [header, ...cells].map((row) =>
		row
			.map((cell, column) =>
				column === 0
					? cell.padEnd(widths[column] ?? 0)
					: cell.padStart(widths[column] ?? 0),
			)
			.join("  ")
			.trimEnd(),
	);
};

/** A bar per day of the window, scaled to the busiest day. */
export const formatDailyChart = (
	rows: readonly UsageDayRow[],
	days: readonly string[],
): string[] => {
	const perDay = new Map<string, number>();
	for (const row of rows) {
		perDay.set(row.day, (perDay.get(row.day) ?? 0) + usageRowTokens(row));
	}
	const most = Math.max(0, ...perDay.values());
	return days.map((day) => {
		const tokens = perDay.get(day) ?? 0;
		const width =
			most > 0 && tokens > 0
				? Math.max(1, Math.round((tokens / most) * BAR_WIDTH))
				: 0;
		return `${day}  ${"#".repeat(width).padEnd(BAR_WIDTH)}  ${tokens > 0 ? formatTokens(tokens) : "-"}`;
	});
};

export interface UsageReportOptions {
	readonly by: UsageGrouping | null;
	/** Every local day of the window, oldest first. */
	readonly days: readonly string[];
	readonly rows: readonly UsageDayRow[];
}

const summaryLines = (
	rows: readonly UsageDayRow[],
	days: readonly string[],
): string[] => {
	const total = totalUsage(rows);
	const lines = [
		`Token usage, last ${days.length} days (${days[0]} to ${days.at(-1)}) · prices as of ${PRICES_AS_OF}`,
		`Total ${formatTokens(usageRowTokens(total))} tokens · ${formatUsd(total.costUsd)} · input ${formatTokens(total.inputTokens)} · output ${formatTokens(total.outputTokens)} · cache write ${formatTokens(total.cacheWriteTokens)} · cache read ${formatTokens(total.cacheReadTokens)}`,
	];
	const unpriced = groupUsage(rows, "model").filter(
		(group) => group.unpricedTokens > 0,
	);
	if (unpriced.length > 0) {
		lines.push(
			`No price (not in cost, marked *): ${unpriced
				.map(
					(group) =>
						`${terminalText(group.name)} ${formatTokens(group.unpricedTokens)}`,
				)
				.join(", ")}`,
		);
	}
	return lines;
};

const projectTable = (rows: readonly UsageDayRow[], all: boolean): string[] => {
	const projects = groupUsage(rows, "project");
	if (all || projects.length <= TOP_PROJECTS) {
		return formatGroupTable("project", projects);
	}
	return [
		...formatGroupTable("project", projects.slice(0, TOP_PROJECTS)),
		`... ${projects.length - TOP_PROJECTS} more projects (un usage --by project)`,
	];
};

/** The text `un usage` prints. */
export const formatUsageReport = ({
	by,
	days,
	rows,
}: UsageReportOptions): string => {
	if (rows.length === 0) {
		return `No token usage found in Claude Code, Codex or Gemini CLI logs in the last ${days.length} days.`;
	}
	const lines = summaryLines(rows, days);
	if (by === "project") {
		lines.push("", ...projectTable(rows, true));
	} else if (by !== null) {
		lines.push("", ...formatGroupTable(by, groupUsage(rows, by)));
	} else {
		const recent = new Set(days.slice(-DEFAULT_TABLE_DAYS));
		lines.push(
			"",
			"Daily tokens",
			...formatDailyChart(rows, days),
			"",
			...formatGroupTable(
				`day (last ${recent.size})`,
				groupUsage(
					rows.filter((row) => recent.has(row.day)),
					"day",
				),
			),
			"",
			...formatGroupTable("tool", groupUsage(rows, "tool")),
			"",
			...formatGroupTable("model", groupUsage(rows, "model")),
			"",
			...projectTable(rows, false),
		);
	}
	return lines.join("\n");
};
