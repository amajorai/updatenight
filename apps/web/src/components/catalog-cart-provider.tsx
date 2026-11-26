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
import {
	CATALOG_CART_STORAGE_KEY,
	type CatalogCartState,
	createCatalogCartItem,
	EMPTY_CATALOG_CART,
	MAX_CART_INSTRUCTIONS_LENGTH,
	MAX_CART_ITEM_INSTRUCTIONS_LENGTH,
	MAX_CATALOG_CART_ITEMS,
	type NewCatalogCartItem,
	parseCatalogCartState,
	serializeCatalogCartState,
} from "@/src/lib/catalog-cart";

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
	const [cart, setCart] = useState<CatalogCartState>(EMPTY_CATALOG_CART);
	const [hydrated, setHydrated] = useState(false);

	useEffect(() => {
		try {
			setCart(
				parseCatalogCartState(localStorage.getItem(CATALOG_CART_STORAGE_KEY))
			);
		} catch {
			setCart(EMPTY_CATALOG_CART);
		}
		setHydrated(true);

		function handleStorage(event: StorageEvent) {
			if (event.key === CATALOG_CART_STORAGE_KEY) {
				setCart(parseCatalogCartState(event.newValue));
			}
		}

		window.addEventListener("storage", handleStorage);
		return () => window.removeEventListener("storage", handleStorage);
	}, []);

	useEffect(() => {
		if (!hydrated) {
			return;
		}
		try {
			localStorage.setItem(
				CATALOG_CART_STORAGE_KEY,
				serializeCatalogCartState(cart)
			);
		} catch {
			// The cart remains usable for this page session if storage is unavailable.
		}
	}, [cart, hydrated]);

	const addItem = useCallback((item: NewCatalogCartItem) => {
		setCart((current) => {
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
	}, []);

	const removeItem = useCallback((id: string) => {
		setCart((current) => ({
			...current,
			items: current.items.filter((item) => item.id !== id),
		}));
	}, []);

	const clearCart = useCallback(() => {
		setCart({
			items: [],
			projectInstructions: "",
			projectInstructionsEnabled: false,
		});
	}, []);

	const setItemSelected = useCallback((id: string, selected: boolean) => {
		setCart((current) => ({
			...current,
			items: current.items.map((item) =>
				item.id === id ? { ...item, selected } : item
			),
		}));
	}, []);

	const selectAll = useCallback((selected: boolean) => {
		setCart((current) => ({
			...current,
			items: current.items.map((item) => ({ ...item, selected })),
		}));
	}, []);

	const setItemInstructions = useCallback(
		(id: string, instructions: string) => {
			setCart((current) => ({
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
		[]
	);

	const setProjectInstructions = useCallback((instructions: string) => {
		setCart((current) => ({
			...current,
			projectInstructions: instructions.slice(0, MAX_CART_INSTRUCTIONS_LENGTH),
		}));
	}, []);

	const setProjectInstructionsEnabled = useCallback((enabled: boolean) => {
		setCart((current) => ({ ...current, projectInstructionsEnabled: enabled }));
	}, []);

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
