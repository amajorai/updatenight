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
/** Claude Code writes this for messages it made up itself, never billed. */
const SYNTHETIC_MODEL = "<synthetic>";

/** One assistant line: the request it belongs to and what it used. */
export interface ClaudeCodeRecord {
	readonly event: UsageEvent;
	/** message id and request id; null when the line has neither. */
	readonly key: string | null;
}

/**
 * Reads one line of a Claude Code transcript
 * (`~/.claude/projects/<folder>/<session>.jsonl`). Only assistant lines carry
 * `message.usage` with `input_tokens`, `output_tokens`,
 * `cache_creation_input_tokens` (split into 5-minute and 1-hour parts under
 * `cache_creation`) and `cache_read_input_tokens`, beside `message.model`,
 * `timestamp` and `cwd`. Everything else, and any bad line, gives null.
 */
export const parseClaudeCodeLine = (line: string): ClaudeCodeRecord | null => {
	if (!(line.includes('"usage"') && line.includes('"assistant"'))) {
		return null;
	}
	const value = parseJsonLine(line);
	if (!isRecord(value) || value.type !== "assistant") {
		return null;
	}
	const message = value.message;
	if (!(isRecord(message) && isRecord(message.usage))) {
		return null;
	}
	const model = modelName(message.model);
	const time =
		typeof value.timestamp === "string"
			? Date.parse(value.timestamp)
			: Number.NaN;
	if (!model || model === SYNTHETIC_MODEL || Number.isNaN(time)) {
		return null;
	}
	const usage = message.usage;
	const cacheWriteTokens = tokenCount(usage.cache_creation_input_tokens);
	const cacheCreation = isRecord(usage.cache_creation)
		? usage.cache_creation
		: {};
	const messageId = typeof message.id === "string" ? message.id : "";
	const requestId = typeof value.requestId === "string" ? value.requestId : "";
	return {
		event: {
			cacheReadTokens: tokenCount(usage.cache_read_input_tokens),
			cacheWrite1hTokens: Math.min(
				cacheWriteTokens,
				tokenCount(cacheCreation.ephemeral_1h_input_tokens),
			),
			cacheWriteTokens,
			fast: usage.speed === "fast",
			inputTokens: tokenCount(usage.input_tokens),
			model,
			outputTokens: tokenCount(usage.output_tokens),
			project: projectName(value.cwd),
			time,
			tool: "claude-code",
			usOnly: usage.inference_geo === "us",
		},
		key: messageId || requestId ? `${messageId}:${requestId}` : null,
	};
};

const eventTokens = (event: UsageEvent): number =>
	event.inputTokens +
	event.outputTokens +
	event.cacheReadTokens +
	event.cacheWriteTokens;

/**
 * Counts each request once. Claude Code writes one line per content block of
 * a reply, each with the reply's usage, and a resumed or forked session
 * copies earlier lines into a new file. Lines of the same message and request
 * are the same request; the one with the most tokens is kept, because the
 * output count of earlier blocks can still be partial.
 */
export class ClaudeCodeDeduper {
	readonly #byKey = new Map<string, UsageEvent>();
	readonly #unkeyed: UsageEvent[] = [];

	add(record: ClaudeCodeRecord): void {
		if (record.key === null) {
			this.#unkeyed.push(record.event);
			return;
		}
		const previous = this.#byKey.get(record.key);
		if (!previous || eventTokens(record.event) > eventTokens(previous)) {
			this.#byKey.set(record.key, record.event);
		}
	}

	events(): UsageEvent[] {
		return [...this.#byKey.values(), ...this.#unkeyed];
	}
}

/** The folders Claude Code keeps transcripts in, old and new locations. */
export const claudeCodeRoots = (home: string): string[] => [
	join(home, ".claude", "projects"),
	join(home, ".config", "claude", "projects"),
];

/** Every Claude Code request since `sinceMs`, each counted once. */
export const scanClaudeCode = async (
	home: string,
	sinceMs: number,
): Promise<UsageEvent[]> => {
	const roots = claudeCodeRoots(home);
	const lists = await Promise.all(
		roots.map((root) =>
			listFiles(root, (name) => name.endsWith(".jsonl"), sinceMs),
		),
	);
	const deduper = new ClaudeCodeDeduper();
	await forEachLimited(lists.flat(), PARALLEL_FILES, async (file) => {
		for await (const line of readLines(file)) {
			const record = parseClaudeCodeLine(line);
			if (record && record.event.time >= sinceMs) {
				deduper.add(record);
			}
		}
	});
	return deduper.events();
};
