"use client";

import { Layers } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCatalogCart } from "@/src/components/catalog-cart-provider";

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
