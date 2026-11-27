"use client";

import { Button } from "@updatenight/ui/components/button";
import { Check, Layers, ShoppingCart } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCatalogCart } from "@/src/components/catalog-cart-provider";
import type { NewCatalogCartItem } from "@/src/lib/catalog-cart";
import { MAX_CATALOG_CART_ITEMS } from "@/src/lib/catalog-cart";

export function CartActionButton({
	item,
	iconOnly = false,
}: {
	iconOnly?: boolean;
	item: NewCatalogCartItem;
}) {
	const { addItem, hydrated, items, removeItem } = useCatalogCart();
	const isInCart = items.some((cartItem) => cartItem.id === item.id);
	const isFull = items.length >= MAX_CATALOG_CART_ITEMS;
	const actionLabel = isInCart ? "Remove from cart" : "Add to cart";
	let buttonTitle = actionLabel;
	if (!hydrated) {
		buttonTitle = "Loading cart";
	} else if (isFull && !isInCart) {
		buttonTitle = "Cart is full";
	}

	return (
		<Button
			aria-label={actionLabel}
			className={iconOnly ? "size-8 rounded-lg p-0" : undefined}
			disabled={!hydrated || (!isInCart && isFull)}
			onClick={() => (isInCart ? removeItem(item.id) : addItem(item))}
			size="sm"
			title={buttonTitle}
			type="button"
			variant={isInCart ? "secondary" : "outline"}
		>
			{isInCart ? (
				<Check aria-hidden="true" className="size-3.5" />
			) : (
				<ShoppingCart aria-hidden="true" className="size-3.5" />
			)}
			{iconOnly ? <span className="sr-only">{actionLabel}</span> : actionLabel}
		</Button>
	);
}

export function CartNavLink() {
	const pathname = usePathname();
	const { items } = useCatalogCart();
	const count = items.length;
	// The stack is a side tool: only show it in the header once it holds
	// something. It stays reachable from the user menu and the mobile menu.
	if (count === 0) {
		return null;
	}
	const label = count === 1 ? "Stack, 1 item" : `Stack, ${count} items`;

	return (
		<Link
			aria-current={pathname === "/cart" ? "page" : undefined}
			aria-label={label}
			className="relative rounded-full p-2 text-foreground/55 outline-none transition-colors hover:bg-foreground/5 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
			href="/cart"
			title="Stack"
		>
			<Layers aria-hidden="true" className="size-4" />
			<span className="absolute -top-0.5 -right-0.5 flex min-w-4 items-center justify-center rounded-full bg-primary px-1 font-semibold text-[9px] text-primary-foreground leading-4">
				{count > 99 ? "99+" : count}
			</span>
		</Link>
	);
}
