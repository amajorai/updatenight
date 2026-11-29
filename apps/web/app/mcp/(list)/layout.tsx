import type { ReactNode } from "react";
import { CatalogListJsonLd } from "@/src/components/seo/list-json-ld";
import { LIST_PAGES } from "@/src/lib/seo/pages";

/**
 * Adds the ItemList structured data and the page's one h1 (the list itself
 * starts at h2) without editing its page.
 */
export default function McpListLayout({ children }: { children: ReactNode }) {
	return (
		<>
			<CatalogListJsonLd kind="mcp" />
			<h1 className="sr-only">{LIST_PAGES.mcp.title}</h1>
			{children}
		</>
	);
}
