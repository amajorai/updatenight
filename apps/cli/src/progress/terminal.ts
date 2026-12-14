import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";

/** How `un progress` talks to the person at the terminal. */
export interface ProgressIo {
	/** Asks one question and answers what was typed; "" on Ctrl+D. */
	ask(question: string): Promise<string>;
	/** Opens the text in the person's editor and answers the saved text. */
	edit(text: string): Promise<string>;
	/** True when a person can answer: both stdin and stdout are a terminal. */
	readonly interactive: boolean;
	write(line: string): void;
}

const SPACES = /\s+/;

const askTerminal = (question: string): Promise<string> =>
	new Promise((resolve) => {
		const reader = createInterface({
			input: process.stdin,
			output: process.stdout,
		});
		let answered = false;
		// Ctrl+D closes the reader without an answer. The readline typings in
		// this workspace drop the EventEmitter methods, so listen through one.
		(reader as unknown as NodeJS.EventEmitter).once("close", () => {
			if (!answered) {
				answered = true;
				process.stdout.write("\n");
				resolve("");
			}
		});
		reader.question(question, (answer) => {
			answered = true;
			reader.close();
			resolve(answer);
		});
	});

/**
 * The editor command: $VISUAL, then $EDITOR, then Notepad on Windows and vi
 * elsewhere. A value such as "code --wait" keeps its arguments.
 */
export const editorCommand = (
	env: Readonly<Record<string, string | undefined>> = process.env,
	platform: NodeJS.Platform = process.platform,
): string[] => {
	const configured = (env.VISUAL || env.EDITOR || "").trim();
	if (configured) {
		return configured.split(SPACES);
	}
	return [platform === "win32" ? "notepad" : "vi"];
};

const editInEditor = async (text: string): Promise<string> => {
	const folder = await mkdtemp(join(tmpdir(), "un-progress-"));
	const file = join(folder, "progress-post.txt");
	try {
		await writeFile(file, `${text}\n`, { encoding: "utf8", mode: 0o600 });
		const [command, ...args] = editorCommand();
		let child: ReturnType<typeof Bun.spawn>;
		try {
			child = Bun.spawn([command ?? "vi", ...args, file], {
				stderr: "inherit",
				stdin: "inherit",
				stdout: "inherit",
			});
		} catch (error) {
			throw new Error(
				`Could not open the editor "${command}". Set EDITOR to the editor you use.`,
				{ cause: error },
			);
		}
		const code = await child.exited;
		if (code !== 0) {
			throw new Error(`The editor stopped with code ${code}. Nothing changed.`);
		}
		return await readFile(file, "utf8");
	} finally {
		await rm(folder, { force: true, recursive: true });
	}
};

/** The real terminal. */
export const terminalIo = (write: (line: string) => void): ProgressIo => ({
	ask: askTerminal,
	edit: editInEditor,
	interactive: Boolean(process.stdin.isTTY && process.stdout.isTTY),
	write,
});
