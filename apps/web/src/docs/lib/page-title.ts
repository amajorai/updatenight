import type { Metadata } from "next";
import { appName } from "./shared";

/**
 * The title of a docs page. The layout adds "| Update Night Docs" to each, so
 * a page that has that name already, the docs home, keeps its title as it is.
 */
export function docsPageTitle(title: string): Metadata["title"] {
	return title.includes(`${appName} Docs`) ? { absolute: title } : title;
}
