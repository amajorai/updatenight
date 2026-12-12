"use client";

import { DropdownMenuItem } from "@updatenight/ui/components/dropdown-menu";
import { Blocks, Check, ExternalLink } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useCatalogCart } from "@/src/components/catalog-cart-provider";
import { MAX_CATALOG_CART_ITEMS } from "@/src/lib/catalog-cart";
import { cartItemForEntry, type DiscoveryEntry } from "@/src/lib/catalog-entry";
import { YOUR_STACK_PATH } from "@/src/lib/stack-redirects";

/**
 * The card menu's stack toggle and "Open in new tab". They read your stack
 * only while the menu is open, so a page of cards does not re-render every
 * card when your stack loads or changes.
 */
export function CardStackMenuItems({ entry }: { entry: DiscoveryEntry }) {
	const { addItem, hydrated, items, removeItem } = useCatalogCart();
	const router = useRouter();
	const item = cartItemForEntry(entry);
	const inStack = items.some((cartItem) => cartItem.id === item.id);
	const full = items.length >= MAX_CATALOG_CART_ITEMS;
	let stackLabel = inStack ? "Remove from stack" : "Add to stack";
	if (!(inStack || hydrated)) {
		stackLabel = "Loading your stack";
	} else if (full && !inStack) {
		stackLabel = "Your stack is full";
	}

	function toggle() {
		if (inStack) {
			removeItem(item.id);
			return;
		}
		addItem(item);
		toast.success("Added to your stack", {
			action: {
				label: "Open",
				onClick: () => router.push(YOUR_STACK_PATH),
			},
		});
	}

	return (
		<>
			<DropdownMenuItem
				disabled={!hydrated || (full && !inStack)}
				onClick={toggle}
			>
				{inStack ? <Check aria-hidden="true" /> : <Blocks aria-hidden="true" />}
				{stackLabel}
			</DropdownMenuItem>
			<DropdownMenuItem
				render={
					<a href={item.href} rel="noopener" target="_blank">
						<ExternalLink aria-hidden="true" />
						Open in new tab
					</a>
				}
			/>
		</>
	);
}
