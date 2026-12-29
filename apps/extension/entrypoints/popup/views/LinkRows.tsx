// A list of links with a picture, a title and one line under it. The popup's
// library and the new tab page (saves, tools, search results) all use it.

import { domainOf, saveTypeLabel } from "@/lib/page-meta";
import type { LibraryItem } from "@/lib/self-library";
import { Thumb } from "./save-parts";

export interface LinkRow {
	id: string;
	href: string;
	title: string;
	meta: string;
	cover: string | null;
	logo: string | null;
}

export function libraryRow(item: LibraryItem): LinkRow {
	const site = item.siteName || domainOf(item.url);
	return {
		id: item._id,
		href: item.url,
		title: item.title || item.url,
		meta: `${saveTypeLabel(item.type)} · ${site}${item.folder ? ` · ${item.folder.name}` : ""}`,
		cover: item.cover,
		logo: item.favicon,
	};
}

/** `newTab`: open links in a new tab, as the popup must, since a click closes it. */
export function LinkRows({ rows, newTab = false }: { rows: LinkRow[]; newTab?: boolean }) {
	return (
		<ul className="lib-list">
			{rows.map((row) => (
				<li key={row.id}>
					<a className="lib-item" href={row.href} target={newTab ? "_blank" : undefined} rel="noreferrer">
						<Thumb cover={row.cover} favicon={row.logo} name={row.title} />
						<span className="lib-text">
							<span className="lib-title">{row.title}</span>
							<span className="lib-meta">{row.meta}</span>
						</span>
					</a>
				</li>
			))}
		</ul>
	);
}
