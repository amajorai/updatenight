import { CATALOG_ENTRY_KINDS, type CatalogEntryKind } from "@updatenight/types";

export const CATALOG_CART_STORAGE_KEY = "updatenight:catalog-cart:v1";
export const MAX_CATALOG_CART_ITEMS = 100;
export const MAX_CART_ITEM_INSTRUCTIONS_LENGTH = 2000;
export const MAX_CART_INSTRUCTIONS_LENGTH = 5000;
export const MAX_CART_ITEM_LOGO_LENGTH = 2000;
const MAX_CART_ITEM_NAME_LENGTH = 200;
const MAX_CART_ITEM_TAGLINE_LENGTH = 500;

export interface CatalogCartItem {
	href: string;
	id: string;
	instructions: string;
	kind: CatalogEntryKind;
	/** Added on 13 Dec; stacks stored before that have none and still parse. */
	logo?: string;
	name: string;
	selected: boolean;
	tagline: string;
}

export type NewCatalogCartItem = Pick<
	CatalogCartItem,
	"href" | "id" | "kind" | "logo" | "name" | "tagline"
>;

export interface CatalogCartState {
	items: CatalogCartItem[];
	projectInstructions: string;
	projectInstructionsEnabled: boolean;
}

export const EMPTY_CATALOG_CART: CatalogCartState = {
	items: [],
	projectInstructions: "",
	projectInstructionsEnabled: false,
};

const KIND_LABELS = {
	component: "Component",
	"component-library": "Component library",
	mcp: "MCP server",
	skill: "Skill",
	tool: "Tool",
} satisfies Record<CatalogEntryKind, string>;

function isSafeInternalHref(value: string): boolean {
	if (
		!value.startsWith("/") ||
		value.startsWith("//") ||
		value.includes("\\")
	) {
		return false;
	}

	for (const character of value) {
		const codePoint = character.codePointAt(0);
		if (codePoint !== undefined && (codePoint < 32 || codePoint === 127)) {
			return false;
		}
	}
	return true;
}

type Check = (value: unknown) => boolean;

const text =
	(min: number, max: number): Check =>
	(value) =>
		typeof value === "string" && value.length >= min && value.length <= max;

const isBoolean: Check = (value) => typeof value === "boolean";

/** An object whose every field passes its check. */
function matches(value: object, checks: Record<string, Check>): boolean {
	const fields = new Map<string, unknown>(Object.entries(value));
	return Object.entries(checks).every(([key, check]) => check(fields.get(key)));
}

// Checked by hand, not with zod: every page loads this file, and zod would
// add its whole library to each of them.
const ITEM_CHECKS: Record<keyof CatalogCartItem, Check> = {
	href: (value) => text(1, 500)(value) && isSafeInternalHref(value as string),
	id: text(1, 200),
	instructions: text(0, MAX_CART_ITEM_INSTRUCTIONS_LENGTH),
	kind: (value) => CATALOG_ENTRY_KINDS.some((kind) => kind === value),
	logo: (value) =>
		value === undefined || text(0, MAX_CART_ITEM_LOGO_LENGTH)(value),
	name: text(1, MAX_CART_ITEM_NAME_LENGTH),
	selected: isBoolean,
	tagline: text(0, MAX_CART_ITEM_TAGLINE_LENGTH),
};

/** The text cut to `max` characters; anything else is no text. */
const cut = (value: unknown, max: number): string =>
	typeof value === "string" ? value.slice(0, max) : "";

function isObject(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * One stored item, or null when it can not be used. Text that is missing or
 * too long is repaired and a field this version does not know is left out, so
 * the item and its notes stay.
 */
function storedItem(value: unknown): CatalogCartItem | null {
	if (!isObject(value)) {
		return null;
	}
	const { href, id, kind, logo, selected } = value;
	const item = {
		href,
		id,
		instructions: cut(value.instructions, MAX_CART_ITEM_INSTRUCTIONS_LENGTH),
		kind,
		...(logo !== undefined && ITEM_CHECKS.logo(logo) ? { logo } : {}),
		name: cut(value.name, MAX_CART_ITEM_NAME_LENGTH),
		selected: selected !== false,
		tagline: cut(value.tagline, MAX_CART_ITEM_TAGLINE_LENGTH),
	};
	return matches(item, ITEM_CHECKS) ? (item as CatalogCartItem) : null;
}

export function createCatalogCartItem(
	item: NewCatalogCartItem
): CatalogCartItem {
	return {
		...item,
		instructions: "",
		name: cut(item.name, MAX_CART_ITEM_NAME_LENGTH),
		selected: true,
		tagline: cut(item.tagline, MAX_CART_ITEM_TAGLINE_LENGTH),
	};
}

/**
 * The stack as this browser stored it. An item that can not be used is left
 * out alone: the page writes back what this answers, so an empty answer for
 * one bad item would delete all the others.
 */
export function parseCatalogCartState(
	rawValue: string | null
): CatalogCartState {
	if (!rawValue) {
		return EMPTY_CATALOG_CART;
	}

	try {
		const parsed: unknown = JSON.parse(rawValue);
		if (
			!(isObject(parsed) && parsed.version === 1 && Array.isArray(parsed.items))
		) {
			return EMPTY_CATALOG_CART;
		}
		return {
			items: parsed.items
				.map(storedItem)
				.filter((item) => item !== null)
				.slice(0, MAX_CATALOG_CART_ITEMS),
			projectInstructions: cut(
				parsed.projectInstructions,
				MAX_CART_INSTRUCTIONS_LENGTH
			),
			projectInstructionsEnabled: parsed.projectInstructionsEnabled === true,
		};
	} catch {
		return EMPTY_CATALOG_CART;
	}
}

export function serializeCatalogCartState(state: CatalogCartState): string {
	return JSON.stringify({
		version: 1,
		items: state.items,
		projectInstructions: state.projectInstructions,
		projectInstructionsEnabled: state.projectInstructionsEnabled,
	});
}

export function buildCatalogCartPrompt({
	items,
	siteUrl,
	projectInstructions,
}: {
	items: CatalogCartItem[];
	projectInstructions?: string;
	siteUrl: string;
}): string {
	const selectedItems = items.filter((item) => item.selected);
	if (selectedItems.length === 0) {
		return "";
	}

	const lines = [
		"Add these selected Update Night catalog items to this project.",
		"Use each item page for its source, setup steps, and implementation details. Add only the selected items listed here.",
		"",
		"Items:",
	];

	for (const item of selectedItems) {
		const itemUrl = new URL(item.href, siteUrl).toString();
		lines.push(
			`- ${KIND_LABELS[item.kind]}: ${singleLine(item.name)} (${itemUrl})`
		);
	}

	const instructions = projectInstructions?.trim();
	if (instructions) {
		lines.push("", "Instructions for the project:", instructions);
	}

	for (const item of selectedItems) {
		const itemInstructions = item.instructions.trim();
		if (itemInstructions) {
			lines.push(
				"",
				`Instructions for ${singleLine(item.name)}:`,
				itemInstructions
			);
		}
	}

	return lines.join("\n");
}

function singleLine(value: string): string {
	return value.replaceAll("\r", " ").replaceAll("\n", " ").trim();
}
