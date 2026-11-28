import type { Metadata } from "next";
import { CatalogCartPage } from "@/src/components/catalog-cart-page";
import { NO_INDEX } from "@/src/lib/site";

export const metadata: Metadata = {
	robots: NO_INDEX,
	title: "Stack",
	description:
		"Select tools and components from Update Night and copy a prompt for your coding agent.",
};

export default function CartPage() {
	return <CatalogCartPage />;
}
