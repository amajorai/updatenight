import {
	CATALOG_ENTRY_KINDS,
	type CatalogEntryKind,
	type PricingTier,
} from "@updatenight/types/entry";

type OptionType = "boolean" | "value";
export interface ParsedOptions {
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

export const PRICING_TIERS = [
	"free",
	"freemium",
	"paid",
	"open-source",
	"unknown",
] as const satisfies readonly PricingTier[];

export const isCatalogEntryKind = (
	value: string,
): value is CatalogEntryKind =>
	CATALOG_ENTRY_KINDS.some((kind) => kind === value);

export const isPricingTier = (value: string): value is PricingTier =>
	PRICING_TIERS.some((tier) => tier === value);

export const parseOptions = (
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

export const readStringOption = (
	options: ParsedOptions,
	name: string,
): string | undefined => {
	const value = options.values.get(name);
	return typeof value === "string" ? value : undefined;
};

export const readBooleanOption = (
	options: ParsedOptions,
	name: string,
): boolean => options.values.get(name) === true;

export const parseInteger = (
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

/** An integer option between minimum and maximum, or the default when absent. */
export const readIntegerOption = (
	options: ParsedOptions,
	name: string,
	defaultValue: number,
	minimum: number,
	maximum: number,
): number =>
	parseInteger(
		readStringOption(options, name),
		name,
		defaultValue,
		minimum,
		maximum,
	);

export const parseKind = (
	value: string | undefined,
): CatalogEntryKind | undefined => {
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

export const ensureNoExtraPositionals = (
	options: ParsedOptions,
	expected: number,
): void => {
	if (options.positionals.length !== expected) {
		throw new Error(`This command expects ${expected} positional argument(s).`);
	}
};

/**
 * The two positionals `<kind> <slug>` that the entry, item-files, add and
 * catalog init and remove commands take, checked in that order.
 */
export const readKindAndSlug = (
	options: ParsedOptions,
): { kind: CatalogEntryKind; slug: string } => {
	ensureNoExtraPositionals(options, 2);
	const [kind, slug] = options.positionals;
	if (!kind || !isCatalogEntryKind(kind)) {
		throw new Error(
			`Entry kind must be one of: ${CATALOG_ENTRY_KINDS.join(", ")}.`,
		);
	}
	if (!slug || slug.startsWith("-")) {
		throw new Error("Entry slug is required.");
	}
	return { kind, slug };
};
