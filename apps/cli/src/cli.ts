import type { CatalogStoreEntry } from "@updatenight/types/catalog-store";
import {
	CATALOG_ENTRY_KINDS,
	type CatalogEntryKind,
	type PricingTier,
} from "@updatenight/types/entry";
import type { EntryFilters, Pagination } from "./api.ts";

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

type OptionType = "boolean" | "value";
interface ParsedOptions {
	readonly positionals: string[];
	readonly values: ReadonlyMap<string, string | true>;
}

const OPTION_ALIASES: Readonly<Record<string, string>> = {
	c: "category",
	d: "days",
	j: "json",
	k: "kind",
	l: "limit",
	o: "offset",
	p: "pricing",
	t: "type",
};

const PRICING_TIERS = [
	"free",
	"freemium",
	"paid",
	"open-source",
	"unknown",
] as const satisfies readonly PricingTier[];

const isCatalogEntryKind = (value: string): value is CatalogEntryKind =>
	CATALOG_ENTRY_KINDS.some((kind) => kind === value);

const isPricingTier = (value: string): value is PricingTier =>
	PRICING_TIERS.some((tier) => tier === value);

const parseOptions = (
	args: readonly string[],
	allowedOptions: Readonly<Record<string, OptionType>>,
): ParsedOptions => {
	const positionals: string[] = [];
	const values = new Map<string, string | true>();
	let positionalOnly = false;

	for (let index = 0; index < args.length; index += 1) {
		const argument = args[index];
		if (argument === undefined) {
			continue;
		}
		if (positionalOnly) {
			positionals.push(argument);
			continue;
		}
		if (argument === "--") {
			positionalOnly = true;
			continue;
		}
		if (!argument.startsWith("-")) {
			positionals.push(argument);
			continue;
		}

		const equalsIndex = argument.indexOf("=");
		const rawName =
			equalsIndex === -1
				? argument.replace(/^-+/, "")
				: argument.slice(0, equalsIndex).replace(/^-+/, "");
		const name =
			rawName.length === 1 ? (OPTION_ALIASES[rawName] ?? rawName) : rawName;
		const optionType = allowedOptions[name];
		if (!optionType) {
			throw new Error(`Unknown option ${argument}.`);
		}
		if (values.has(name)) {
			throw new Error(`Option --${name} can only be used once.`);
		}

		if (optionType === "boolean") {
			if (equalsIndex !== -1) {
				throw new Error(`Option --${name} does not take a value.`);
			}
			values.set(name, true);
			continue;
		}

		const value =
			equalsIndex === -1 ? args[index + 1] : argument.slice(equalsIndex + 1);
		if (value === undefined || value.length === 0 || value.startsWith("--")) {
			throw new Error(`Option --${name} requires a value.`);
		}
		values.set(name, value);
		if (equalsIndex === -1) {
			index += 1;
		}
	}

	return { positionals, values };
};

const readStringOption = (
	options: ParsedOptions,
	name: string,
): string | undefined => {
	const value = options.values.get(name);
	return typeof value === "string" ? value : undefined;
};

const readBooleanOption = (options: ParsedOptions, name: string): boolean =>
	options.values.get(name) === true;

const parseInteger = (
	value: string | undefined,
	name: string,
	defaultValue: number,
	minimum: number,
	maximum: number,
): number => {
	if (value === undefined) {
		return defaultValue;
	}
	if (!/^\d+$/.test(value)) {
		throw new Error(`--${name} must be an integer.`);
	}
	const parsed = Number(value);
	if (!Number.isSafeInteger(parsed) || parsed < minimum || parsed > maximum) {
		throw new Error(`--${name} must be between ${minimum} and ${maximum}.`);
	}
	return parsed;
};

const parseKind = (value: string | undefined): CatalogEntryKind | undefined => {
	if (value === undefined) {
		return undefined;
	}
	if (!isCatalogEntryKind(value)) {
		throw new Error(
			`--kind must be one of: ${CATALOG_ENTRY_KINDS.join(", ")}.`,
		);
	}
	return value;
};

const ensureNoExtraPositionals = (
	options: ParsedOptions,
	expected: number,
): void => {
	if (options.positionals.length !== expected) {
		throw new Error(`This command expects ${expected} positional argument(s).`);
	}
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

const DEFAULT_MANIFEST_PATH = "catalog-store/manifest.json";

const splitCsvOption = (value: string | undefined): string[] =>
	value === undefined
		? []
		: value
				.split(",")
				.map((item) => item.trim())
				.filter(Boolean);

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

const catalogCommand = (args: readonly string[]): CliCommand => {
	const [action, ...actionArgs] = args;
	if (!action) {
		throw new Error(
			"Catalog action is required. Use init, validate, list, status, remove, or publish.",
		);
	}
	const manifestOptions = { manifest: "value" } as const;
	const manifestPath = (options: ParsedOptions): string =>
		readStringOption(options, "manifest") ?? DEFAULT_MANIFEST_PATH;

	if (action === "init") {
		const options = parseOptions(actionArgs, {
			categories: "value",
			"component-library": "value",
			"component-slug": "value",
			description: "value",
			"docs-url": "value",
			"homepage-url": "value",
			name: "value",
			pricing: "value",
			"repo-url": "value",
			tagline: "value",
			tags: "value",
			manifest: "value",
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
		const name = readStringOption(options, "name");
		const homepageUrl = readStringOption(options, "homepage-url");
		if (!name) {
			throw new Error("Catalog init requires --name.");
		}
		if (!homepageUrl) {
			throw new Error("Catalog init requires --homepage-url.");
		}
		const pricingValue = readStringOption(options, "pricing") ?? "unknown";
		if (!isPricingTier(pricingValue)) {
			throw new Error(`--pricing must be one of: ${PRICING_TIERS.join(", ")}.`);
		}
		const componentLibrarySlug = readStringOption(options, "component-library");
		const componentSlug = readStringOption(options, "component-slug");
		if (kindValue === "component" && !(componentLibrarySlug && componentSlug)) {
			throw new Error(
				"Component entries require --component-library and --component-slug.",
			);
		}
		if (kindValue !== "component" && (componentLibrarySlug || componentSlug)) {
			throw new Error(
				"--component-library and --component-slug are only valid for components.",
			);
		}
		const entry: CatalogStoreEntry = {
			categories: splitCsvOption(readStringOption(options, "categories")),
			description:
				readStringOption(options, "description") ?? `${name} catalog entry.`,
			homepageUrl,
			kind: kindValue,
			name,
			pricing: pricingValue,
			screenshots: [],
			slug,
			tagline: readStringOption(options, "tagline") ?? name,
			tags: splitCsvOption(readStringOption(options, "tags")),
			...(componentLibrarySlug ? { componentLibrarySlug } : {}),
			...(componentSlug ? { componentSlug } : {}),
			...(readStringOption(options, "docs-url")
				? { docsUrl: readStringOption(options, "docs-url") }
				: {}),
			...(readStringOption(options, "repo-url")
				? { repoUrl: readStringOption(options, "repo-url") }
				: {}),
		};
		return {
			command: "catalog-init",
			entry,
			manifestPath: manifestPath(options),
		};
	}

	if (action === "validate" || action === "list" || action === "status") {
		const options = parseOptions(actionArgs, {
			...manifestOptions,
			json: "boolean",
		});
		ensureNoExtraPositionals(options, 0);
		return {
			command:
				action === "validate"
					? "catalog-validate"
					: action === "list"
						? "catalog-list"
						: "catalog-status",
			json: readBooleanOption(options, "json"),
			manifestPath: manifestPath(options),
		};
	}

	if (action === "remove") {
		const options = parseOptions(actionArgs, manifestOptions);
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
			command: "catalog-remove",
			kind: kindValue,
			slug,
			manifestPath: manifestPath(options),
		};
	}

	if (action === "publish") {
		const options = parseOptions(actionArgs, {
			...manifestOptions,
			draft: "boolean",
			"dry-run": "boolean",
			title: "value",
		});
		ensureNoExtraPositionals(options, 0);
		return {
			command: "catalog-publish",
			draft: readBooleanOption(options, "draft"),
			dryRun: readBooleanOption(options, "dry-run"),
			manifestPath: manifestPath(options),
			title: readStringOption(options, "title"),
		};
	}

	throw new Error(
		`Unknown catalog action ${action}. Use init, validate, list, status, remove, or publish.`,
	);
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
