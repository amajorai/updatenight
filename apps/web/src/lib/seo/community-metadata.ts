import type { BuildEvent, ShowcaseProject } from "@updatenight/types";
import type { Metadata } from "next";
import { projectShareSubject } from "../share/subjects";
import { NO_INDEX } from "../site";
import {
	buildListMetadata,
	buildMetadata,
	type ListMetadataInput,
	listPageNumber,
	type SearchParams,
} from "./metadata";

/**
 * Metadata of a community list (projects, events, talent, stacks, launches):
 * its own title, text, address and canonical, so a shared link never reads as
 * the home page. `robots` closes it to search while the section has too few
 * entries. Later pages are never indexed: each entry has a page of its own.
 */
export function communityListMetadata(
	input: ListMetadataInput,
	searchParams: SearchParams,
	robots: typeof NO_INDEX | undefined
): Metadata {
	const metadata = buildListMetadata(
		{ ...input, empty: listPageNumber(searchParams) > 1 },
		searchParams
	);
	return robots ? { ...metadata, robots } : metadata;
}

/** Metadata of a project's page, with the project's own share card. */
export function projectMetadata(
	project: Pick<
		ShowcaseProject,
		"description" | "id" | "owner" | "tagline" | "title"
	>,
	indexed: boolean
): Metadata {
	const { card, path } = projectShareSubject(project);
	const metadata = buildMetadata({
		title: project.title,
		description: project.tagline?.trim() || project.description,
		image: card,
		path,
	});
	return indexed ? metadata : { ...metadata, robots: NO_INDEX };
}

/** Metadata of an event's page. */
export function eventMetadata(
	event: Pick<BuildEvent, "description" | "id" | "title">,
	indexed: boolean
): Metadata {
	const metadata = buildMetadata({
		title: event.title,
		description: event.description,
		path: `/events/${encodeURIComponent(event.id)}`,
	});
	return indexed ? metadata : { ...metadata, robots: NO_INDEX };
}
