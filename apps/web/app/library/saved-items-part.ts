import type { SavedItemsPage } from "@updatenight/types";

/** How many saved posts and stories the Library reads at a time. */
export const SAVED_ITEMS_PART = 50;

export const NO_SAVED_ITEMS: SavedItemsPage = {
	items: [],
	nextBefore: null,
	total: 0,
};
