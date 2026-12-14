import type { EntryFilters, Pagination } from "./api.ts";
import { catalogCommand } from "./cli-catalog.ts";
import type { CliCommand } from "./cli-command.ts";
import {
	ensureNoExtraPositionals,
	parseKind,
	parseOptions,
	readBooleanOption,
	readIntegerOption,
	readKindAndSlug,
	readStringOption,
} from "./cli-options.ts";
import { progressCommand } from "./progress/command.ts";
import { usageCommand } from "./usage/command.ts";

const searchCommand = (args: readonly string[]): CliCommand => {
	const options = parseOptions(args, {
		category: "value",
		json: "boolean",
		kind: "value",
		limit: "value",
		offset: "value",
		page: "value",
		pricing: "value",
		type: "value",
	});
	const query = options.positionals.join(" ").trim();
	if (!query) {
		throw new Error("Search requires a query.");
	}
	if (options.values.has("kind") && options.values.has("type")) {
		throw new Error("Use either --kind or --type, not both.");
	}
	if (options.values.has("offset") && options.values.has("page")) {
		throw new Error("Use either --offset or --page, not both.");
	}

	const kind = parseKind(
		readStringOption(options, "kind") ?? readStringOption(options, "type"),
	);
	const category = readStringOption(options, "category");
	const pricing = readStringOption(options, "pricing");
	if (category !== undefined && category.trim() === "") {
		throw new Error("--category cannot be empty.");
	}
	if (pricing !== undefined && pricing.trim() === "") {
		throw new Error("--pricing cannot be empty.");
	}

	const pagination: Pagination = options.values.has("offset")
		? {
				mode: "offset",
				offset: readIntegerOption(
					options,
					"offset",
					0,
					0,
					Number.MAX_SAFE_INTEGER,
				),
			}
		: {
				mode: "page",
				page: readIntegerOption(
					options,
					"page",
					1,
					1,
					Number.MAX_SAFE_INTEGER,
				),
			};

	const filters: EntryFilters = {
		query,
		...(kind ? { kind } : {}),
		...(category ? { category } : {}),
		...(pricing ? { pricing } : {}),
	};
	return {
		command: "search",
		filters,
		json: readBooleanOption(options, "json"),
		limit: readIntegerOption(options, "limit", 20, 1, 200),
		pagination,
		query,
	};
};

const entryCommand = (args: readonly string[]): CliCommand => {
	const options = parseOptions(args, { json: "boolean" });
	const { kind, slug } = readKindAndSlug(options);
	return {
		command: "entry",
		json: readBooleanOption(options, "json"),
		kind,
		slug,
	};
};

const newsCommand = (args: readonly string[]): CliCommand => {
	const options = parseOptions(args, {
		days: "value",
		json: "boolean",
		limit: "value",
		page: "value",
	});
	ensureNoExtraPositionals(options, 0);
	return {
		command: "news",
		days: readIntegerOption(options, "days", 7, 1, 3650),
		json: readBooleanOption(options, "json"),
		limit: readIntegerOption(options, "limit", 30, 1, 200),
		page: readIntegerOption(options, "page", 1, 1, Number.MAX_SAFE_INTEGER),
	};
};

const itemFilesCommand = (args: readonly string[]): CliCommand => {
	const options = parseOptions(args, { json: "boolean" });
	const { kind, slug } = readKindAndSlug(options);
	return {
		command: "item-files",
		json: readBooleanOption(options, "json"),
		kind,
		slug,
	};
};

const addCommand = (args: readonly string[]): CliCommand => {
	const options = parseOptions(args, {
		cwd: "value",
		"dry-run": "boolean",
		force: "boolean",
		json: "boolean",
	});
	const { kind, slug } = readKindAndSlug(options);
	return {
		command: "add",
		directory: readStringOption(options, "cwd") ?? ".",
		dryRun: readBooleanOption(options, "dry-run"),
		force: readBooleanOption(options, "force"),
		json: readBooleanOption(options, "json"),
		kind,
		slug,
	};
};

export const parseCliArgs = (args: readonly string[]): CliCommand => {
	if (args.length === 0 || args[0] === "tui") {
		if (args.length > 1) {
			throw new Error("The tui command does not accept arguments.");
		}
		return { command: "tui" };
	}

	const [command, ...commandArgs] = args;
	if (
		command === undefined ||
		command === "help" ||
		command === "--help" ||
		command === "-h"
	) {
		return { command: "help" };
	}
	if (command === "--version" || command === "-V") {
		return { command: "version" };
	}
	if (commandArgs.includes("--help") || commandArgs.includes("-h")) {
		return { command: "help" };
	}

	switch (command) {
		case "login":
		case "logout":
			if (commandArgs.length !== 0) {
				throw new Error(`${command} does not accept arguments.`);
			}
			return { command };
		case "search":
			return searchCommand(commandArgs);
		case "entry":
		case "detail":
			return entryCommand(commandArgs);
		case "news":
			return newsCommand(commandArgs);
		case "usage":
			return usageCommand(commandArgs);
		case "progress":
			return progressCommand(commandArgs);
		case "item-files":
			return itemFilesCommand(commandArgs);
		case "add":
			return addCommand(commandArgs);
		case "catalog":
			return catalogCommand(commandArgs);
		default:
			throw new Error(
				"Unknown command " +
					command +
					". Run un --help to see available commands.",
			);
	}
};
