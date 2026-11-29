import type { ReactNode } from "react";
import { CatalogListJsonLd } from "@/src/components/seo/list-json-ld";
import { LIST_PAGES } from "@/src/lib/seo/pages";

/**
 * Adds the ItemList structured data and the page's one h1 (the list itself
 * starts at h2) without editing its page.
 */
export default function SkillsListLayout({
	children,
}: {
	children: ReactNode;
}) {
	return (
		<>
			<CatalogListJsonLd kind="skill" />
			<h1 className="sr-only">{LIST_PAGES.skills.title}</h1>
			{children}
		</>
	);
}
