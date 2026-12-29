/**
 * The command line of the skills. Run from the repo root:
 *
 *   bun run --env-file=apps/server/.env packages/scraper/src/skills/cli.ts single-url <url>
 *
 * The result is printed as JSON. An error is one line, with exit code 1.
 */
import { readFile } from "node:fs/promises";
import { text } from "node:stream/consumers";
import { parseArgs } from "node:util";
import { errorMessage } from "../error-text.ts";
import {
	runBulkTextSkill,
	runDiscordLinkSkill,
	runGithubStarsSkill,
	runSingleUrlSkill,
	runTelegramLinkSkill,
	SkillInputError,
} from "./index.ts";

export const SKILL_USAGE = `Usage:
  single-url <url>
  github-stars <repository url>
  discord-link <message url>
  telegram-link <post url> [--channel <relay channel>]
  bulk-text <file, or - for standard input>`;

export async function runSkillCommand(args: string[]): Promise<unknown> {
	const { positionals, values } = parseArgs({
		allowPositionals: true,
		args,
		options: { channel: { type: "string" } },
	});
	const [name, value] = positionals;
	if (!(name && value) || positionals.length > 2) {
		throw new SkillInputError(SKILL_USAGE);
	}
	switch (name) {
		case "single-url":
			return await runSingleUrlSkill({ url: value });
		case "github-stars":
			return await runGithubStarsSkill({ url: value });
		case "discord-link":
			return await runDiscordLinkSkill({ url: value });
		case "telegram-link":
			return await runTelegramLinkSkill({
				channel: values.channel,
				url: value,
			});
		case "bulk-text":
			return await runBulkTextSkill({
				text: await (value === "-"
					? text(process.stdin)
					: readFile(value, "utf8")),
			});
		default:
			throw new SkillInputError(`Unknown skill "${name}".\n${SKILL_USAGE}`);
	}
}

if (import.meta.main) {
	runSkillCommand(process.argv.slice(2))
		.then((result) => {
			console.log(JSON.stringify(result, null, "\t"));
			process.exit(0);
		})
		.catch((error: unknown) => {
			console.error(errorMessage(error));
			process.exit(1);
		});
}
