import type {
	UsagePeriod,
	UsageRank,
	UsageTool,
} from "@updatenight/types/usage";

/**
 * Token usage as the API answers it (packages/api/src/lib/usage-stats.ts),
 * and the pure helpers the profile card, the leaderboard and the account
 * section share to write numbers the same way.
 */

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

/** GET /api/usage/users/:handle */
export interface PublicUsage {
	profile: { avatar: string | null; handle: string; name: string };
	summary: UsageSummary | null;
}

export interface UsageSettings {
	usageOnLeaderboard: boolean;
	usageSharing: boolean;
}

/** GET /api/usage/me */
export interface MyUsage {
	command: string;
	profile: { handle: string; isPublic: boolean } | null;
	profileUrl: string | null;
	settings: UsageSettings;
	summary: UsageSummary | null;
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

/** GET /api/usage/leaderboard */
export interface Leaderboard {
	/** People on the board with at least one synced day, in any period. */
	count: number;
	items: LeaderboardRow[];
	period: UsagePeriod;
	rank: UsageRank;
}

const UNITS = ["", "K", "M", "B", "T"] as const;
const TRAILING_ZERO = /\.0$/;

/** A token count in a few characters: 950, 12K, 1.2M, 3.4B. */
export function formatTokens(value: number): string {
	if (!Number.isFinite(value) || value <= 0) {
		return "0";
	}
	let unit = 0;
	let scaled = value;
	while (scaled >= 1000 && unit < UNITS.length - 1) {
		scaled /= 1000;
		unit += 1;
	}
	let text =
		scaled < 10 && unit > 0 ? scaled.toFixed(1) : String(Math.round(scaled));
	// 999,950 rounds up to "1000K"; that is 1M.
	if (Number(text) >= 1000 && unit < UNITS.length - 1) {
		unit += 1;
		text = "1.0";
	}
	return `${text.replace(TRAILING_ZERO, "")}${UNITS[unit]}`;
}

const CENTS = new Intl.NumberFormat("en-US", {
	currency: "USD",
	maximumFractionDigits: 2,
	minimumFractionDigits: 2,
	style: "currency",
});
const DOLLARS = new Intl.NumberFormat("en-US", {
	currency: "USD",
	maximumFractionDigits: 0,
	style: "currency",
});

/** US dollars: $0.42, $18.20, $1,240, and "<$0.01" for a sliver of a cent. */
export function formatUsd(value: number): string {
	if (!Number.isFinite(value) || value <= 0) {
		return "$0.00";
	}
	if (value < 0.01) {
		return "<$0.01";
	}
	return value < 1000 ? CENTS.format(value) : DOLLARS.format(value);
}

const DAY_LABEL = new Intl.DateTimeFormat("en-US", {
	day: "numeric",
	month: "short",
	timeZone: "UTC",
});

/** "2026-12-11" as "Dec 11". */
export function formatDay(day: string): string {
	const date = new Date(`${day}T00:00:00Z`);
	return Number.isNaN(date.getTime()) ? day : DAY_LABEL.format(date);
}

/** "3 days", "1 day". */
export function formatDays(count: number): string {
	return `${count} ${count === 1 ? "day" : "days"}`;
}

/**
 * Each value as a share of the largest, from 0 to 1, for a bar's length.
 * A value above zero keeps a sliver, so a small day still shows.
 */
export function barShares(values: readonly number[]): number[] {
	const top = Math.max(0, ...values);
	if (top === 0) {
		return values.map(() => 0);
	}
	return values.map((value) =>
		value > 0 ? Math.max(0.02, Math.min(1, value / top)) : 0
	);
}

/** A project's name, with work outside a named folder called "Other". */
export function projectLabel(project: string): string {
	return project.trim() || "Other";
}

/** Whether a summary has anything to draw. */
export function hasUsage(
	summary: UsageSummary | null
): summary is UsageSummary {
	return Boolean(summary && summary.totals.activeDays > 0);
}

export const LEADERBOARD_RANKS = [
	{ label: "Tokens", value: "tokens" },
	{ label: "Spend", value: "spend" },
] as const satisfies readonly { label: string; value: UsageRank }[];

export const LEADERBOARD_PERIODS = [
	{ label: "Today", value: "day" },
	{ label: "Week", value: "week" },
	{ label: "All time", value: "all" },
] as const satisfies readonly { label: string; value: UsagePeriod }[];

/** The rank of a leaderboard address; anything else is tokens. */
export function leaderboardRank(value: unknown): UsageRank {
	return value === "spend" ? "spend" : "tokens";
}

/** The period of a leaderboard address; anything else is the week. */
export function leaderboardPeriod(value: unknown): UsagePeriod {
	return value === "day" || value === "all" ? value : "week";
}

/** The address of one tab of the leaderboard, with the defaults left out. */
export function leaderboardHref(rank: UsageRank, period: UsagePeriod): string {
	const query = new URLSearchParams();
	if (rank !== "tokens") {
		query.set("rank", rank);
	}
	if (period !== "week") {
		query.set("period", period);
	}
	const search = query.toString();
	return search ? `/leaderboard?${search}` : "/leaderboard";
}

/**
 * Whether people can sync their usage yet. The sync runs in the `un` CLI
 * (`un usage --sync`), and no CLI release with that command can be
 * downloaded yet, so the account page leaves the sharing panel out rather
 * than show a command nobody can run. Turn this on with the first CLI
 * release that has the command. Until someone syncs, the leaderboard and the
 * profile card stay hidden by themselves.
 */
export const USAGE_SYNC_AVAILABLE = false;
