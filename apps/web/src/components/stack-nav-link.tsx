"use client";

import { Blocks } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCatalogCart } from "@/src/components/catalog-cart-provider";
import { stackCountLabel } from "@/src/components/stacks/stacks-header";
import { YOUR_STACK_PATH } from "@/src/lib/stack-redirects";

/** Your stack in the header, once it holds something, with how many. */
export function StackNavLink() {
	const pathname = usePathname();
	const { items } = useCatalogCart();
	const count = items.length;
	// Only show it once your stack holds something. Stacks in the menus
	// always leads to it too.
	if (count === 0) {
		return null;
	}
	const label =
		count === 1 ? "Your stack, 1 item" : `Your stack, ${count} items`;

	return (
		<Link
			aria-current={pathname === YOUR_STACK_PATH ? "page" : undefined}
			aria-label={label}
			className="relative rounded-full p-2 text-foreground/55 outline-none transition-colors hover:bg-foreground/5 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
			href={YOUR_STACK_PATH}
			title="Your stack"
		>
			<Blocks aria-hidden="true" className="size-4" />
			<span className="absolute -top-0.5 -right-0.5 flex min-w-4 items-center justify-center rounded-full bg-primary px-1 font-semibold text-[9px] text-primary-foreground leading-4">
				{stackCountLabel(count)}
			</span>
		</Link>
	);
}
