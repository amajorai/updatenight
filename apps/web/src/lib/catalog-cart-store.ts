import {
	CATALOG_CART_STORAGE_KEY,
	type CatalogCartState,
	EMPTY_CATALOG_CART,
	parseCatalogCartState,
	serializeCatalogCartState,
} from "./catalog-cart";

export type CartStorage = Pick<Storage, "getItem" | "setItem">;

export interface CatalogCartStore {
	/** Makes one change on the stack as it is stored now, and stores it. */
	change: (
		edit: (current: CatalogCartState) => CatalogCartState
	) => CatalogCartState;
	/** The stack as this browser has it now. Never writes. */
	read: () => CatalogCartState;
}

/**
 * Your stack in the browser's storage, which every open tab shares. A tab
 * writes only for a change made in it, on top of what is stored at that
 * moment: a tab that wrote back what it heard from another one would undo
 * what that one has stored since.
 */
export function createCatalogCartStore(
	storage: () => CartStorage
): CatalogCartStore {
	let state = EMPTY_CATALOG_CART;
	// The stored text `state` was read from or written as.
	let savedText: string | null = null;
	// True when `state` could not be stored: this tab alone has it then.
	let unsaved = false;

	function read(): CatalogCartState {
		try {
			const text = storage().getItem(CATALOG_CART_STORAGE_KEY);
			if (text !== savedText) {
				state = parseCatalogCartState(text);
				savedText = text;
				unsaved = false;
			}
		} catch {
			// Without storage the stack lasts as long as this page.
		}
		return state;
	}

	function change(
		edit: (current: CatalogCartState) => CatalogCartState
	): CatalogCartState {
		const current = read();
		const next = edit(current);
		if (next === current && !unsaved) {
			return current;
		}
		state = next;
		try {
			const text = serializeCatalogCartState(next);
			storage().setItem(CATALOG_CART_STORAGE_KEY, text);
			savedText = text;
			unsaved = false;
		} catch {
			unsaved = true;
		}
		return state;
	}

	return { change, read };
}
