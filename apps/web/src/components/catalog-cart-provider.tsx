"use client";

import {
	createContext,
	type ReactNode,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useState,
} from "react";
import { usePageRestored } from "@/src/hooks/use-page-restored";
import {
	CATALOG_CART_STORAGE_KEY,
	type CatalogCartState,
	createCatalogCartItem,
	EMPTY_CATALOG_CART,
	MAX_CART_INSTRUCTIONS_LENGTH,
	MAX_CART_ITEM_INSTRUCTIONS_LENGTH,
	MAX_CATALOG_CART_ITEMS,
	type NewCatalogCartItem,
} from "@/src/lib/catalog-cart";
import { createCatalogCartStore } from "@/src/lib/catalog-cart-store";

interface CatalogCartContextValue extends CatalogCartState {
	addItem: (item: NewCatalogCartItem) => void;
	clearCart: () => void;
	hydrated: boolean;
	removeItem: (id: string) => void;
	selectAll: (selected: boolean) => void;
	setItemInstructions: (id: string, instructions: string) => void;
	setItemSelected: (id: string, selected: boolean) => void;
	setProjectInstructions: (instructions: string) => void;
	setProjectInstructionsEnabled: (enabled: boolean) => void;
}

const CatalogCartContext = createContext<CatalogCartContextValue | null>(null);

export function CatalogCartProvider({ children }: { children: ReactNode }) {
	const [store] = useState(() => createCatalogCartStore(() => localStorage));
	const [cart, setCart] = useState<CatalogCartState>(EMPTY_CATALOG_CART);
	const [hydrated, setHydrated] = useState(false);

	const showStored = useCallback(() => setCart(store.read()), [store]);
	usePageRestored(showStored);

	useEffect(() => {
		showStored();
		setHydrated(true);

		// Another tab changed the stack (no key: it cleared the storage).
		function handleStorage(event: StorageEvent) {
			if (event.key === null || event.key === CATALOG_CART_STORAGE_KEY) {
				showStored();
			}
		}

		window.addEventListener("storage", handleStorage);
		return () => window.removeEventListener("storage", handleStorage);
	}, [showStored]);

	const change = useCallback(
		(edit: (current: CatalogCartState) => CatalogCartState) =>
			setCart(store.change(edit)),
		[store]
	);

	const addItem = useCallback(
		(item: NewCatalogCartItem) => {
			change((current) => {
				if (
					current.items.some((existing) => existing.id === item.id) ||
					current.items.length >= MAX_CATALOG_CART_ITEMS
				) {
					return current;
				}

				return {
					...current,
					items: [...current.items, createCatalogCartItem(item)],
				};
			});
		},
		[change]
	);

	const removeItem = useCallback(
		(id: string) => {
			change((current) => ({
				...current,
				items: current.items.filter((item) => item.id !== id),
			}));
		},
		[change]
	);

	const clearCart = useCallback(() => {
		change(() => EMPTY_CATALOG_CART);
	}, [change]);

	const setItemSelected = useCallback(
		(id: string, selected: boolean) => {
			change((current) => ({
				...current,
				items: current.items.map((item) =>
					item.id === id ? { ...item, selected } : item
				),
			}));
		},
		[change]
	);

	const selectAll = useCallback(
		(selected: boolean) => {
			change((current) => ({
				...current,
				items: current.items.map((item) => ({ ...item, selected })),
			}));
		},
		[change]
	);

	const setItemInstructions = useCallback(
		(id: string, instructions: string) => {
			change((current) => ({
				...current,
				items: current.items.map((item) =>
					item.id === id
						? {
								...item,
								instructions: instructions.slice(
									0,
									MAX_CART_ITEM_INSTRUCTIONS_LENGTH
								),
							}
						: item
				),
			}));
		},
		[change]
	);

	const setProjectInstructions = useCallback(
		(instructions: string) => {
			change((current) => ({
				...current,
				projectInstructions: instructions.slice(
					0,
					MAX_CART_INSTRUCTIONS_LENGTH
				),
			}));
		},
		[change]
	);

	const setProjectInstructionsEnabled = useCallback(
		(enabled: boolean) => {
			change((current) => ({
				...current,
				projectInstructionsEnabled: enabled,
			}));
		},
		[change]
	);

	const value = useMemo(
		() => ({
			...cart,
			addItem,
			clearCart,
			hydrated,
			removeItem,
			selectAll,
			setItemInstructions,
			setItemSelected,
			setProjectInstructions,
			setProjectInstructionsEnabled,
		}),
		[
			cart,
			addItem,
			clearCart,
			hydrated,
			removeItem,
			selectAll,
			setItemInstructions,
			setItemSelected,
			setProjectInstructions,
			setProjectInstructionsEnabled,
		]
	);

	return (
		<CatalogCartContext.Provider value={value}>
			{children}
		</CatalogCartContext.Provider>
	);
}

export function useCatalogCart(): CatalogCartContextValue {
	const context = useContext(CatalogCartContext);
	if (!context) {
		throw new Error("useCatalogCart must be used within CatalogCartProvider");
	}
	return context;
}
