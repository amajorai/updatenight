// Token usage: the numbers the CLI (`un usage --sync`) sends to the API and
// the shapes the web app, the API and MCP read back. Totals only: no prompts,
// no code, no file paths. Pure and safe to load in a browser.

/** The coding tools whose local logs the CLI reads. */
export const USAGE_TOOLS = ["claude-code", "codex", "gemini-cli"] as const;
export type UsageTool = (typeof USAGE_TOOLS)[number];

/** Display names for the tools. */
export const USAGE_TOOL_NAMES: Record<UsageTool, string> = {
	"claude-code": "Claude Code",
	codex: "Codex",
	"gemini-cli": "Gemini CLI",
};

/** Most rows one sync may send. */
export const USAGE_SYNC_MAX_ROWS = 5000;
/** Oldest day a sync may send, counted back from today. */
export const USAGE_SYNC_MAX_DAYS = 400;
/** Longest model or project name kept. */
export const USAGE_NAME_MAX = 80;

/**
 * One day of one model in one project of one tool. `project` is the last
 * part of the working folder's name only (for example "updatenight"), never
 * a path. Costs are in US dollars, priced by the CLI's dated price table.
 */
export interface UsageDayRow {
	readonly cacheReadTokens: number;
	readonly cacheWriteTokens: number;
	readonly costUsd: number;
	/** YYYY-MM-DD in the person's local time. */
	readonly day: string;
	readonly inputTokens: number;
	readonly model: string;
	readonly outputTokens: number;
	readonly project: string;
	readonly tool: UsageTool;
}

/**
 * POST /api/usage/sync body. A sync replaces the rows its computer stored for
 * the days it sends; the rows of the person's other computers stay.
 */
export interface UsageSyncBody {
	/**
	 * The random id the CLI made for this computer, a UUID. It is never the
	 * computer's name. A CLI from before the ids sends none.
	 */
	readonly device?: string;
	/** The date of the price table the costs came from, YYYY-MM-DD. */
	readonly pricesAsOf: string;
	readonly rows: readonly UsageDayRow[];
}

export const USAGE_PERIODS = ["day", "week", "all"] as const;
export type UsagePeriod = (typeof USAGE_PERIODS)[number];

export const USAGE_RANKS = ["tokens", "spend"] as const;
export type UsageRank = (typeof USAGE_RANKS)[number];

/** The total tokens of a row: input, output and both cache kinds. */
export function usageRowTokens(
	row: Pick<
		UsageDayRow,
		"cacheReadTokens" | "cacheWriteTokens" | "inputTokens" | "outputTokens"
	>
): number {
	return (
		row.inputTokens +
		row.outputTokens +
		row.cacheReadTokens +
		row.cacheWriteTokens
	);
}
