import type { CatalogStoreEntry } from "@updatenight/types/catalog-store";
import {
	CATALOG_ENTRY_KINDS,
	type CatalogEntryKind,
} from "@updatenight/types/entry";
import type { EntryFilters, Pagination } from "./api.ts";
import { catalogCommand } from "./cli-catalog.ts";
import {
	ensureNoExtraPositionals,
	isCatalogEntryKind,
	parseInteger,
	parseKind,
	parseOptions,
	readBooleanOption,
	readStringOption,
} from "./cli-options.ts";

export type CliCommand =
	| { readonly command: "tui" }
	| { readonly command: "help" }
	| { readonly command: "version" }
	| { readonly command: "login" }
	| { readonly command: "logout" }
	| {
			readonly command: "search";
			readonly query: string;
			readonly filters: EntryFilters;
			readonly limit: number;
			readonly pagination: Pagination;
			readonly json: boolean;
	  }
	| {
			readonly command: "entry";
			readonly kind: CatalogEntryKind;
			readonly slug: string;
			readonly json: boolean;
	  }
	| {
			readonly command: "news";
			readonly days: number;
			readonly limit: number;
			readonly page: number;
			readonly json: boolean;
	  }
	| {
			readonly command: "item-files";
			readonly kind: CatalogEntryKind;
			readonly slug: string;
			readonly json: boolean;
	  }
	| {
			readonly command: "add";
			readonly kind: CatalogEntryKind;
			readonly slug: string;
			readonly directory: string;
			readonly force: boolean;
			readonly dryRun: boolean;
			readonly json: boolean;
	  }
	| {
			readonly command: "catalog-init";
			readonly entry: CatalogStoreEntry;
			readonly manifestPath: string;
	  }
	| {
			readonly command: "catalog-validate" | "catalog-list" | "catalog-status";
			readonly manifestPath: string;
			readonly json: boolean;
	  }
	| {
			readonly command: "catalog-remove";
			readonly kind: CatalogEntryKind;
			readonly slug: string;
			readonly manifestPath: string;
	  }
	| {
			readonly command: "catalog-publish";
			readonly manifestPath: string;
			readonly title: string | undefined;
			readonly draft: boolean;
			readonly dryRun: boolean;
	  };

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
				offset: parseInteger(
					readStringOption(options, "offset"),
					"offset",
					0,
					0,
					Number.MAX_SAFE_INTEGER,
				),
			}
		: {
				mode: "page",
				page: parseInteger(
					readStringOption(options, "page"),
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
		limit: parseInteger(
			readStringOption(options, "limit"),
			"limit",
			20,
			1,
			200,
		),
		pagination,
		query,
	};
};

const entryCommand = (args: readonly string[]): CliCommand => {
	const options = parseOptions(args, { json: "boolean" });
	ensureNoExtraPositionals(options, 2);
	const kindValue = options.positionals[0];
	const slug = options.positionals[1];
	if (!kindValue || !isCatalogEntryKind(kindValue)) {
		throw new Error(
			`Entry kind must be one of: ${CATALOG_ENTRY_KINDS.join(", ")}.`,
		);
	}
	if (!slug || slug.startsWith("-")) {
		throw new Error("Entry slug is required.");
	}
	return {
		command: "entry",
		json: readBooleanOption(options, "json"),
		kind: kindValue,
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
		days: parseInteger(readStringOption(options, "days"), "days", 7, 1, 3650),
		json: readBooleanOption(options, "json"),
		limit: parseInteger(
			readStringOption(options, "limit"),
			"limit",
			30,
			1,
			200,
		),
		page: parseInteger(
			readStringOption(options, "page"),
			"page",
			1,
			1,
			Number.MAX_SAFE_INTEGER,
		),
	};
};

const itemFilesCommand = (args: readonly string[]): CliCommand => {
	const options = parseOptions(args, { json: "boolean" });
	ensureNoExtraPositionals(options, 2);
	const kindValue = options.positionals[0];
	const slug = options.positionals[1];
	if (!kindValue || !isCatalogEntryKind(kindValue)) {
		throw new Error(
			`Entry kind must be one of: ${CATALOG_ENTRY_KINDS.join(", ")}.`,
		);
	}
	if (!slug || slug.startsWith("-")) {
		throw new Error("Entry slug is required.");
	}
	return {
		command: "item-files",
		json: readBooleanOption(options, "json"),
		kind: kindValue,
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
	ensureNoExtraPositionals(options, 2);
	const kindValue = options.positionals[0];
	const slug = options.positionals[1];
	if (!kindValue || !isCatalogEntryKind(kindValue)) {
		throw new Error(
			`Entry kind must be one of: ${CATALOG_ENTRY_KINDS.join(", ")}.`,
		);
	}
	if (!slug || slug.startsWith("-")) {
		throw new Error("Entry slug is required.");
	}
	return {
		command: "add",
		directory: readStringOption(options, "cwd") ?? ".",
		dryRun: readBooleanOption(options, "dry-run"),
		force: readBooleanOption(options, "force"),
		json: readBooleanOption(options, "json"),
		kind: kindValue,
		slug,
	};
};

export const CLI_HELP = [
	"un — search and browse the Update Night catalog",
	"",
	"Usage:",
	"  un                              Open the interactive catalog",
	"  un search <query> [options]     Search catalog entries",
	"  un entry <kind> <slug> [options]  Show one entry",
	"  un news [options]               List recent AI developer news",
	"  un item-files <kind> <slug>     Show installable files for an entry",
	"  un add <kind> <slug> [options]  Install catalog files into this project",
	"  un catalog <action> [options]   Author, validate, or publish catalog entries",
	"  un login                        Sign in with device authorization",
	"  un logout                       Remove saved credentials",
	"",
	"Search options:",
	"  -k, --kind, --type <kind>       tool, skill, mcp, component-library, component",
	"  -c, --category <slug>           Filter by category slug",
	"  -p, --pricing <tier>            Filter by pricing tier",
	"  -l, --limit <count>             Results per page (1-200, default 20)",
	"      --page <number>             Page number (default 1)",
	"  -o, --offset <count>            Start at this result (cannot combine with --page)",
	"  -j, --json                      Print machine-readable JSON",
	"",
	"News options:",
	"  -d, --days <count>              Include news from the last N days (default 7)",
	"  -l, --limit <count>             Results per page (1-200, default 30)",
	"      --page <number>             Page number (default 1)",
	"  -j, --json                      Print machine-readable JSON",
	"",
	"Install options:",
	"  -j, --json                      Print item file details as JSON",
	"",
	"Add options:",
	"      --cwd <directory>           Write files under this directory (default .)",
	"      --force                     Replace existing regular files",
	"      --dry-run                   Show file writes without changing files",
	"      --json                      Print machine-readable results",
	"",
	"Catalog actions:",
	"  init <kind> <slug>              Add a catalog entry (requires --name and --homepage-url)",
	"  validate                        Validate the manifest before a pull request",
	"  list                            List entries from the local manifest",
	"  status                          Show manifest entry counts and Git changes",
	"  remove <kind> <slug>            Remove an entry from the local manifest",
	"  publish                         Push a catalog change and open a GitHub pull request",
	"  --name <name> --homepage-url <url>  Required fields for catalog init",
	"  --categories <a,b> --tags <a,b>      Optional catalog init metadata",
	"  --component-library <slug> --component-slug <slug>  Component parent metadata",
	"  --title <text>                  Pull request title",
	"  --draft                         Open a draft pull request",
	"  --manifest <path>               Manifest path (default catalog-store/manifest.json)",
	"      --dry-run                   Preview install or publish work without writes",
	"",
	"Examples:",
	'  un search "vector database" --kind tool --limit 10 --json',
	"  un search button --kind component-library --offset 20",
	"  un entry mcp github",
	"  un item-files component shadcn-ui-button --json",
	"  un add component shadcn-ui-button",
	'  un catalog init tool my-tool --name "My Tool" --homepage-url https://example.com',
	"  un catalog validate",
	"  un catalog publish --draft --dry-run",
	"  un news --days 3 --json",
	"  un --help",
].join("\n");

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
