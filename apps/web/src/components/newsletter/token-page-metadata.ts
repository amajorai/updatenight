import type { Metadata } from "next";
import { NO_INDEX } from "@/src/lib/site";

/**
 * Metadata of a personal page behind an email link: never indexed, and its
 * address (the link holds the token) is not passed on to other sites.
 */
export function tokenPageMetadata(title: string): Metadata {
	return { title, robots: NO_INDEX, referrer: "no-referrer" };
}
