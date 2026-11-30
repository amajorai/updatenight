import type { ReactNode } from "react";
import { PublishersListJsonLd } from "@/src/components/seo/list-json-ld";

/** Adds the ItemList structured data of the list without editing its page. */
export default function PublishersListLayout({
	children,
}: {
	children: ReactNode;
}) {
	return (
		<>
			<PublishersListJsonLd />
			{children}
		</>
	);
}
