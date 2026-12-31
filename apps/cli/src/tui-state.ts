import type { CatalogEntryKind } from "@updatenight/types/entry";
import { CATALOG_CATEGORIES } from "@updatenight/types/taxonomy";
import type { Entry, NewsItem } from "./api.ts";

// The tabs, browse filters and list selection of the catalog TUI, as plain
// data and pure functions.

export const TABS = ["Search", "News", "Browse"] as const;
export type Tab = (typeof TABS)[number];

export const KINDS: readonly {
	readonly kind: CatalogEntryKind;
	readonly label: string;
}[] = [
	{ kind: "tool", label: "Tools" },
	{ kind: "skill", label: "Skills" },
	{ kind: "mcp", label: "MCP Servers" },
	{ kind: "component-library", label: "Component Libraries" },
	{ kind: "component", label: "Components" },
];

export const CATEGORIES: readonly {
	readonly label: string;
	readonly slug: string | null;
}[] = [
	{ label: "All categories", slug: null },
	...CATALOG_CATEGORIES.map(({ name, slug }) => ({ label: name, slug })),
];

export type SelectedItem =
	| { readonly kind: "entry"; readonly item: Entry }
	| { readonly kind: "news"; readonly item: NewsItem };

export const visibleWindowStart = (
	selectedIndex: number,
	itemCount: number,
	windowSize: number,
): number =>
	Math.max(
		0,
		Math.min(
			selectedIndex - windowSize + 1,
			Math.max(0, itemCount - windowSize),
		),
	);

export const nextTab = (tab: Tab, direction: 1 | -1): Tab => {
	const currentIndex = TABS.indexOf(tab);
	const nextIndex = (currentIndex + direction + TABS.length) % TABS.length;
	return TABS[nextIndex] ?? "Search";
};

export const nextIndex = (
	current: number,
	direction: -1 | 1,
	count: number,
): number =>
	count === 0 ? 0 : Math.max(0, Math.min(count - 1, current + direction));

/**
 * The browse kind one step left (-1) or right (1) of the current one,
 * stopping at either end of KINDS.
 */
export const stepKind = (
	current: CatalogEntryKind,
	direction: -1 | 1,
): CatalogEntryKind | undefined => {
	const currentIndex = KINDS.findIndex(({ kind }) => kind === current);
	const targetIndex = Math.max(
		0,
		Math.min(KINDS.length - 1, currentIndex + direction),
	);
	return KINDS[targetIndex]?.kind;
};
