import type { CatalogStoreEntry } from "@updatenight/types/catalog-store";
import { CATALOG_ENTRY_KINDS } from "@updatenight/types/entry";
import type { CliCommand } from "./cli.ts";
import {
	ensureNoExtraPositionals,
	isCatalogEntryKind,
	isPricingTier,
	type ParsedOptions,
	parseOptions,
	PRICING_TIERS,
	readBooleanOption,
	readStringOption,
} from "./cli-options.ts";

const DEFAULT_MANIFEST_PATH = "catalog-store/manifest.json";

const splitCsvOption = (value: string | undefined): string[] =>
	value === undefined
		? []
		: value
				.split(",")
				.map((item) => item.trim())
				.filter(Boolean);

export const catalogCommand = (args: readonly string[]): CliCommand => {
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
