import type { Metadata } from "next";
import { CatalogCartPage } from "@/src/components/catalog-cart-page";

export const metadata: Metadata = {
	title: "Cart | Update Night",
	description:
		"Select tools and components from Update Night and copy a prompt for your coding agent.",
};

export default function CartPage() {
	return <CatalogCartPage />;
}
