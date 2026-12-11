import { join } from "node:path";
import { tokenCount, type UsageEvent } from "./event.ts";
import {
	forEachLimited,
	isRecord,
	listFiles,
	modelName,
	parseJsonLine,
	projectName,
	readLines,
} from "./files.ts";

const PARALLEL_FILES = 8;
const ROLLOUT_FILE = /^rollout-.*\.jsonl$/;
const UNKNOWN_MODEL = "unknown";

interface TokenUsage {
	readonly cached: number;
	readonly input: number;
	readonly output: number;
	readonly total: number;
}

const readTokenUsage = (value: unknown): TokenUsage | null =>
	isRecord(value)
		? {
				cached: tokenCount(value.cached_input_tokens),
				input: tokenCount(value.input_tokens),
				output: tokenCount(value.output_tokens),
				total: tokenCount(value.total_tokens),
			}
		: null;

const sameUsage = (a: TokenUsage, b: TokenUsage): boolean =>
	a.cached === b.cached &&
	a.input === b.input &&
	a.output === b.output &&
	a.total === b.total;

const difference = (
	now: TokenUsage,
	before: TokenUsage | null,
): TokenUsage => ({
	cached: Math.max(0, now.cached - (before?.cached ?? 0)),
	input: Math.max(0, now.input - (before?.input ?? 0)),
	output: Math.max(0, now.output - (before?.output ?? 0)),
	total: Math.max(0, now.total - (before?.total ?? 0)),
});

/**
 * Reads one Codex rollout file (`~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl`)
 * line by line. The file's first `session_meta` line gives the starting
 * `cwd`; each `turn_context` line gives the `model` and `cwd` of the turns
 * after it. `event_msg` lines of type `token_count` carry
 * `info.total_token_usage` (running total for the session) and
 * `info.last_token_usage` (the latest request alone). Codex repeats a
 * token_count with an unchanged total, so a line counts only when the total
 * moved. Input includes cached input, as OpenAI bills it, so cached tokens
 * are taken out of input and counted as cache reads. Output includes
 * reasoning tokens.
 */
export class CodexFileParser {
	#cwd: unknown = null;
	#model: string | null = null;
	#sawMeta = false;
	#total: TokenUsage | null = null;

	line(line: string): UsageEvent | null {
		if (line.includes("session_meta")) {
			this.#readMeta(parseJsonLine(line));
			return null;
		}
		if (line.includes("turn_context")) {
			this.#readTurn(parseJsonLine(line));
			return null;
		}
		if (line.includes("token_count")) {
			return this.#readTokens(parseJsonLine(line));
		}
		return null;
	}

	#readMeta(value: unknown): void {
		// Later session_meta lines describe the sessions this one was forked from.
		if (this.#sawMeta || !isRecord(value) || value.type !== "session_meta") {
			return;
		}
		const payload = value.payload;
		if (!isRecord(payload)) {
			return;
		}
		this.#sawMeta = true;
		this.#cwd ??= payload.cwd;
		this.#model ??= modelName(payload.model);
	}

	#readTurn(value: unknown): void {
		if (!(isRecord(value) && value.type === "turn_context")) {
			return;
		}
		const payload = value.payload;
		if (!isRecord(payload)) {
			return;
		}
		if (typeof payload.cwd === "string") {
			this.#cwd = payload.cwd;
		}
		this.#model = modelName(payload.model) ?? this.#model;
	}

	#readTokens(value: unknown): UsageEvent | null {
		if (!(isRecord(value) && value.type === "event_msg")) {
			return null;
		}
		const payload = value.payload;
		if (!isRecord(payload) || payload.type !== "token_count") {
			return null;
		}
		const info = payload.info;
		const time =
			typeof value.timestamp === "string"
				? Date.parse(value.timestamp)
				: Number.NaN;
		if (!isRecord(info) || Number.isNaN(time)) {
			return null;
		}
		const total = readTokenUsage(info.total_token_usage);
		if (!total || (this.#total && sameUsage(total, this.#total))) {
			return null;
		}
		const used =
			readTokenUsage(info.last_token_usage) ?? difference(total, this.#total);
		this.#total = total;
		const cached = Math.min(used.cached, used.input);
		return {
			cacheReadTokens: cached,
			cacheWrite1hTokens: 0,
			cacheWriteTokens: 0,
			fast: false,
			inputTokens: used.input - cached,
			model: this.#model ?? UNKNOWN_MODEL,
			outputTokens: used.output,
			project: projectName(this.#cwd),
			time,
			tool: "codex",
			usOnly: false,
		};
	}
}

/** Every Codex request since `sinceMs`. */
export const scanCodex = async (
	home: string,
	sinceMs: number,
): Promise<UsageEvent[]> => {
	const files = await listFiles(
		join(home, ".codex", "sessions"),
		(name) => ROLLOUT_FILE.test(name),
		sinceMs,
	);
	const events: UsageEvent[] = [];
	await forEachLimited(files, PARALLEL_FILES, async (file) => {
		const parser = new CodexFileParser();
		for await (const line of readLines(file)) {
			const event = parser.line(line);
			if (event && event.time >= sinceMs) {
				events.push(event);
			}
		}
	});
	return events;
};
