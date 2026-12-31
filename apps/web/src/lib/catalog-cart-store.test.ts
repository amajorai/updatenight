import { describe, expect, it } from "bun:test";
import {
	CATALOG_CART_STORAGE_KEY,
	type CatalogCartState,
	createCatalogCartItem,
	EMPTY_CATALOG_CART,
	parseCatalogCartState,
} from "./catalog-cart";
import { type CartStorage, createCatalogCartStore } from "./catalog-cart-store";

/** One browser's storage, which counts its writes and can refuse them. */
function browser() {
	const kept = new Map<string, string>();
	const box: { full: boolean; storage: CartStorage; writes: number } = {
		full: false,
		storage: {
			getItem: (key) => kept.get(key) ?? null,
			setItem: (key, value) => {
				if (box.full) {
					throw new DOMException("Full", "QuotaExceededError");
				}
				box.writes += 1;
				kept.set(key, value);
			},
		},
		writes: 0,
	};
	const stored = () =>
		parseCatalogCartState(kept.get(CATALOG_CART_STORAGE_KEY) ?? null);
	return { box, stored, tab: () => createCatalogCartStore(() => box.storage) };
}

const add = (name: string) => (current: CatalogCartState) => ({
	...current,
	items: [
		...current.items,
		createCatalogCartItem({
			href: `/tools/${name}`,
			id: `tool:${name}`,
			kind: "tool",
			name,
			tagline: "",
		}),
	],
});
const note = (projectInstructions: string) => (current: CatalogCartState) => ({
	...current,
	projectInstructions,
});
const names = (state: CatalogCartState) => state.items.map(({ name }) => name);

describe("your stack in the browser's storage", () => {
	it("is empty at first and is still there for the next page", () => {
		const { box, tab } = browser();
		expect(tab().read()).toEqual(EMPTY_CATALOG_CART);
		tab().change(add("bun"));
		expect(names(tab().read())).toEqual(["bun"]);
		expect(box.writes).toBe(1);
	});

	it("never writes what another tab changed, so it can not undo it", () => {
		const { box, stored, tab } = browser();
		const typing = tab();
		const other = tab();
		typing.change(note("K"));
		expect(other.read().projectInstructions).toBe("K");
		typing.change(note("Ke"));
		// The other tab hears of the first letter only now.
		expect(other.read().projectInstructions).toBe("Ke");
		expect(box.writes).toBe(2);
		expect(stored().projectInstructions).toBe("Ke");
	});

	it("keeps the items of both tabs, also of one that heard of nothing", () => {
		const { stored, tab } = browser();
		const one = tab();
		const two = tab();
		one.read();
		two.read();
		one.change(add("bun"));
		expect(names(two.change(add("astro")))).toEqual(["bun", "astro"]);
		expect(names(one.read())).toEqual(["bun", "astro"]);
		expect(names(stored())).toEqual(["bun", "astro"]);
	});

	it("stores nothing for a change that changes nothing", () => {
		const { box, tab } = browser();
		const store = tab();
		const before = store.change(add("bun"));
		expect(store.change((current) => current)).toBe(before);
		expect(store.read()).toBe(before);
		expect(box.writes).toBe(1);
	});

	it("keeps the changes on this page while they can not be stored", () => {
		const { box, stored, tab } = browser();
		const store = tab();
		store.change(add("bun"));
		box.full = true;
		store.change(add("astro"));
		expect(names(store.change(add("vite")))).toEqual(["bun", "astro", "vite"]);
		expect(names(store.read())).toEqual(["bun", "astro", "vite"]);
		expect(names(stored())).toEqual(["bun"]);
		box.full = false;
		store.change(note("x"));
		expect(names(stored())).toEqual(["bun", "astro", "vite"]);
	});

	it("works for this page in a browser without storage", () => {
		const store = createCatalogCartStore(() => {
			throw new DOMException("Blocked", "SecurityError");
		});
		store.change(add("bun"));
		expect(names(store.change(add("astro")))).toEqual(["bun", "astro"]);
	});

	it("is empty again after another tab cleared the storage", () => {
		const kept = new Map<string, string>();
		const store = createCatalogCartStore(() => ({
			getItem: (key) => kept.get(key) ?? null,
			setItem: (key, value) => {
				kept.set(key, value);
			},
		}));
		store.change(add("bun"));
		kept.clear();
		expect(store.read()).toEqual(EMPTY_CATALOG_CART);
	});
});
