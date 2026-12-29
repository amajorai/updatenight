import type { PublicBuilderProfile } from "@updatenight/types";
import type { Metadata } from "next";
import { personShareSubject } from "../share/subjects";
import { NO_INDEX } from "../site";
import { buildMetadata, COMMUNITY_INDEXABLE } from "./metadata";

/**
 * Metadata of a person's page. A public profile gets its own canonical,
 * description and share card, all from what the page shows, and enters the
 * index only once people pages are open to it (COMMUNITY_INDEXABLE). A hidden
 * profile, which only its owner can open, gets a tab title and nothing else.
 */
export function personMetadata(
	profile: Pick<
		PublicBuilderProfile,
		"bio" | "displayName" | "handle" | "headline" | "isPublic"
	>,
	indexable: boolean = COMMUNITY_INDEXABLE
): Metadata {
	if (!profile.isPublic) {
		return { robots: NO_INDEX, title: profile.displayName };
	}
	const { card, path } = personShareSubject(profile);
	const metadata = buildMetadata({
		title: profile.displayName,
		description: profile.headline?.trim() || profile.bio,
		image: card,
		path,
		type: "profile",
	});
	return indexable ? metadata : { ...metadata, robots: NO_INDEX };
}
