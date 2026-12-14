import type { CliCommand } from "../cli-command.ts";
import {
	ensureNoExtraPositionals,
	parseOptions,
	readBooleanOption,
	readIntegerOption,
	readStringOption,
} from "../cli-options.ts";

const MAX_PROGRESS_DAYS = 30;

/**
 * Parses `un progress [--days N] [--project NAME] [--cwd DIR] [--no-usage]
 * [--save | --json]` and `un progress review`.
 */
export const progressCommand = (args: readonly string[]): CliCommand => {
	if (args[0] === "review") {
		if (args.length > 1) {
			throw new Error("un progress review does not accept options.");
		}
		return { command: "progress-review" };
	}
	const options = parseOptions(args, {
		cwd: "value",
		days: "value",
		json: "boolean",
		"no-usage": "boolean",
		project: "value",
		save: "boolean",
	});
	ensureNoExtraPositionals(options, 0);
	const json = readBooleanOption(options, "json");
	const save = readBooleanOption(options, "save");
	if (json && save) {
		throw new Error("Use either --json or --save, not both.");
	}
	const project = readStringOption(options, "project")?.trim();
	if (project !== undefined && project === "") {
		throw new Error("--project cannot be empty.");
	}
	return {
		command: "progress",
		days: readIntegerOption(options, "days", 1, 1, MAX_PROGRESS_DAYS),
		directory: readStringOption(options, "cwd") ?? ".",
		json,
		project: project ?? null,
		save,
		usage: !readBooleanOption(options, "no-usage"),
	};
};
