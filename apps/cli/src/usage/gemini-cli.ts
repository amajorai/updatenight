import { readdir, readFile } from "node:fs/promises";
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
	UNKNOWN_PROJECT,
} from "./files.ts";

const PARALLEL_FILES = 8;
const UNKNOWN_MODEL = "unknown";
/** Legacy single-object session files are read whole; skip absurd ones. */
const MAX_JSON_FILE_BYTES = 64 * 1024 * 1024;

/**
 * The messages of one Gemini CLI chat file, keyed by session and message id.
 * Gemini CLI writes `~/.gemini/tmp/<project>/chats/session-*.jsonl`: a
 * metadata line (`sessionId`, `projectHash`, `startTime`), then message
 * lines (`id`, `timestamp`, `type`, and for replies `type: "gemini"`,
 * `model` and `tokens` with `input`, `output`, `cached`, `thoughts`, `tool`,
 * `total`), `{"$set": {...}}` lines that may hold a `messages` array, and
 * `$patch` / `$rewindTo` edits. A message written again with the same id
 * replaces the earlier copy. Older versions wrote one `session-*.json`
 * object with `sessionId` and `messages`.
 */
export class GeminiChatReader {
	readonly #messages = new Map<string, Record<string, unknown>>();
	#sessionId = "";

	/** Takes one parsed record of a `.jsonl` chat file. */
	record(value: unknown): void {
		if (!isRecord(value)) {
			return;
		}
		if (typeof value.sessionId === "string" && !("type" in value)) {
			this.#sessionId = value.sessionId;
		}
		if (Array.isArray(value.messages)) {
			this.#addAll(value.messages);
		}
		const set = value.$set;
		if (isRecord(set) && typeof set.sessionId === "string") {
			this.#sessionId = set.sessionId;
		}
		if (isRecord(set) && Array.isArray(set.messages)) {
			this.#addAll(set.messages);
		}
		if (typeof value.id === "string" && !("$patch" in value)) {
			this.#add(value);
		}
	}

	#addAll(messages: readonly unknown[]): void {
		for (const message of messages) {
			if (isRecord(message) && typeof message.id === "string") {
				this.#add(message);
			}
		}
	}

	#add(message: Record<string, unknown>): void {
		this.#messages.set(String(message.id), message);
	}

	/** The billed replies, keyed so copies of the same reply count once. */
	replies(project: string): Map<string, UsageEvent> {
		const replies = new Map<string, UsageEvent>();
		for (const [id, message] of this.#messages) {
			const event = geminiReplyEvent(message, project);
			if (event) {
				replies.set(`${this.#sessionId}:${id}`, event);
			}
		}
		return replies;
	}
}

/**
 * One Gemini reply as a usage event. `tokens.input` (the prompt) includes
 * cached tokens, which are counted as cache reads instead; tool-use prompt
 * tokens are input and thinking tokens are output, as Google bills them.
 */
export const geminiReplyEvent = (
	message: Record<string, unknown>,
	project: string,
): UsageEvent | null => {
	const tokens = message.tokens;
	const time =
		typeof message.timestamp === "string"
			? Date.parse(message.timestamp)
			: Number.NaN;
	if (message.type !== "gemini" || !isRecord(tokens) || Number.isNaN(time)) {
		return null;
	}
	const prompt = tokenCount(tokens.input);
	const cached = Math.min(prompt, tokenCount(tokens.cached));
	return {
		cacheReadTokens: cached,
		cacheWrite1hTokens: 0,
		cacheWriteTokens: 0,
		fast: false,
		inputTokens: prompt - cached + tokenCount(tokens.tool),
		model: modelName(message.model) ?? UNKNOWN_MODEL,
		outputTokens: tokenCount(tokens.output) + tokenCount(tokens.thoughts),
		project,
		time,
		tool: "gemini-cli",
		usOnly: false,
	};
};

/**
 * The project of a Gemini CLI temp folder. The folder name is a hash or a
 * short name, so the project comes from the `.project_root` file Gemini CLI
 * keeps there, which holds the working folder's path.
 */
const readProject = async (folder: string): Promise<string> => {
	try {
		const root = await readFile(join(folder, ".project_root"), "utf8");
		return projectName(root.trim());
	} catch {
		return UNKNOWN_PROJECT;
	}
};

const readChatFile = async (
	file: string,
	reader: GeminiChatReader,
): Promise<void> => {
	if (file.endsWith(".jsonl")) {
		for await (const line of readLines(file)) {
			reader.record(parseJsonLine(line));
		}
		return;
	}
	try {
		const text = await readFile(file, "utf8");
		if (text.length <= MAX_JSON_FILE_BYTES) {
			reader.record(parseJsonLine(text));
		}
	} catch {
		// An unreadable file counts as empty.
	}
};

/** Every Gemini CLI reply since `sinceMs`, each counted once. */
export const scanGeminiCli = async (
	home: string,
	sinceMs: number,
): Promise<UsageEvent[]> => {
	const tmp = join(home, ".gemini", "tmp");
	let folders: string[];
	try {
		folders = (await readdir(tmp, { withFileTypes: true }))
			.filter((entry) => entry.isDirectory())
			.map((entry) => join(tmp, entry.name));
	} catch {
		return [];
	}
	const replies = new Map<string, UsageEvent>();
	await forEachLimited(folders, PARALLEL_FILES, async (folder) => {
		const files = await listFiles(
			join(folder, "chats"),
			(name) => name.endsWith(".jsonl") || name.endsWith(".json"),
			sinceMs,
		);
		if (files.length === 0) {
			return;
		}
		const project = await readProject(folder);
		for (const file of files) {
			const reader = new GeminiChatReader();
			await readChatFile(file, reader);
			for (const [key, event] of reader.replies(project)) {
				if (event.time >= sinceMs) {
					replies.set(key, event);
				}
			}
		}
	});
	return [...replies.values()];
};
