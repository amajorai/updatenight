import { CATALOG_ENTRY_KINDS, type CatalogEntryKind } from "@updatenight/types";

export const CATALOG_CART_STORAGE_KEY = "updatenight:catalog-cart:v1";
export const MAX_CATALOG_CART_ITEMS = 100;
export const MAX_CART_ITEM_INSTRUCTIONS_LENGTH = 2000;
export const MAX_CART_INSTRUCTIONS_LENGTH = 5000;
export const MAX_CART_ITEM_LOGO_LENGTH = 2000;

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

/** An object whose every field passes its check, with no field besides them. */
function matches(value: unknown, checks: Record<string, Check>): boolean {
	if (typeof value !== "object" || value === null || Array.isArray(value)) {
		return false;
	}
	const fields = new Map<string, unknown>(Object.entries(value));
	return (
		[...fields.keys()].every((key) => Object.hasOwn(checks, key)) &&
		Object.entries(checks).every(([key, check]) => check(fields.get(key)))
	);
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
	name: text(1, 200),
	selected: isBoolean,
	tagline: text(0, 500),
};

const STATE_CHECKS: Record<keyof CatalogCartState | "version", Check> = {
	items: (value) =>
		Array.isArray(value) &&
		value.length <= MAX_CATALOG_CART_ITEMS &&
		value.every((item) => matches(item, ITEM_CHECKS)),
	projectInstructions: text(0, MAX_CART_INSTRUCTIONS_LENGTH),
	projectInstructionsEnabled: isBoolean,
	version: (value) => value === 1,
};

function isStoredCart(value: unknown): value is CatalogCartState {
	return matches(value, STATE_CHECKS);
}

export function createCatalogCartItem(
	item: NewCatalogCartItem
): CatalogCartItem {
	return {
		...item,
		instructions: "",
		selected: true,
	};
}

export function parseCatalogCartState(
	rawValue: string | null
): CatalogCartState {
	if (!rawValue) {
		return EMPTY_CATALOG_CART;
	}

	try {
		const parsed: unknown = JSON.parse(rawValue);
		return isStoredCart(parsed)
			? {
					items: parsed.items,
					projectInstructions: parsed.projectInstructions,
					projectInstructionsEnabled: parsed.projectInstructionsEnabled,
				}
			: EMPTY_CATALOG_CART;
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
