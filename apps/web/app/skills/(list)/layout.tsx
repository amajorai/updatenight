import type { ReactNode } from "react";
import { CatalogListJsonLd } from "@/src/components/seo/list-json-ld";

/** Adds the ItemList structured data of the list without editing its page. */
export default function SkillsListLayout({
	children,
}: {
	children: ReactNode;
}) {
	return (
		<>
			<CatalogListJsonLd kind="skill" />
			{children}
		</>
	);
}
