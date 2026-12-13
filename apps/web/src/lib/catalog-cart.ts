import { CATALOG_ENTRY_KINDS, type CatalogEntryKind } from "@updatenight/types";
import { z } from "zod";

export const CATALOG_CART_STORAGE_KEY = "updatenight:catalog-cart:v1";
export const MAX_CATALOG_CART_ITEMS = 100;
export const MAX_CART_ITEM_INSTRUCTIONS_LENGTH = 2000;
export const MAX_CART_INSTRUCTIONS_LENGTH = 5000;
export const MAX_CART_ITEM_LOGO_LENGTH = 2000;

const cartItemSchema = z
	.object({
		href: z.string().min(1).max(500).refine(isSafeInternalHref),
		id: z.string().min(1).max(200),
		instructions: z.string().max(MAX_CART_ITEM_INSTRUCTIONS_LENGTH),
		kind: z.enum(CATALOG_ENTRY_KINDS),
		// Added on 13 Dec; stacks stored before that have none and still parse.
		logo: z.string().max(MAX_CART_ITEM_LOGO_LENGTH).optional(),
		name: z.string().min(1).max(200),
		selected: z.boolean(),
		tagline: z.string().max(500),
	})
	.strict();

const cartStateSchema = z
	.object({
		items: z.array(cartItemSchema).max(MAX_CATALOG_CART_ITEMS),
		projectInstructions: z.string().max(MAX_CART_INSTRUCTIONS_LENGTH),
		projectInstructionsEnabled: z.boolean(),
		version: z.literal(1),
	})
	.strict();

export type CatalogCartItem = z.infer<typeof cartItemSchema>;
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
		const result = cartStateSchema.safeParse(parsed);
		return result.success
			? {
					items: result.data.items,
					projectInstructions: result.data.projectInstructions,
					projectInstructionsEnabled: result.data.projectInstructionsEnabled,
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
