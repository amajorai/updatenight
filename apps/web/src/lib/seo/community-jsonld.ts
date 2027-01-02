import type { ShowcaseProject } from "@updatenight/types";
import type { PublicIssue } from "@updatenight/types/newsletter";
import { type SharedStack, sharedStackPath } from "@updatenight/types/stack";
import { absoluteUrl, breadcrumbJsonLd } from "../json-ld";
import { placeName } from "../names";
import { SITE_URL } from "../site";
import { clampDescription, SITE_NAME } from "./metadata";

/**
 * The structured data of projects, stacks and newsletter issues: only what
 * the page itself shows. A page adds it only while search engines may list
 * it. People pages have none, as they are closed to search
 * (COMMUNITY_INDEXABLE).
 */

/** Google shows at most about this many characters of a headline. */
const HEADLINE_MAX = 110;

const ORGANIZATION = {
	"@id": `${SITE_URL}/#organization`,
	"@type": "Organization",
	name: SITE_NAME,
	url: SITE_URL,
} as const;

const person = ({ handle, name }: { handle: string; name: string }) => ({
	"@type": "Person",
	name,
	url: absoluteUrl(`/people/${encodeURIComponent(handle)}`),
});

/** The address of an entry, in full: some entries lead to another site. */
const fullUrl = (url: string) => new URL(url, SITE_URL).href;

/** A project, by the person who made it. */
export function projectJsonLd(
	project: Pick<
		ShowcaseProject,
		| "category"
		| "createdAt"
		| "demoUrl"
		| "description"
		| "id"
		| "owner"
		| "sourceUrl"
		| "tagline"
		| "tags"
		| "title"
	>
) {
	const path = `/projects/${encodeURIComponent(project.id)}`;
	const sameAs = [project.demoUrl, project.sourceUrl].filter(Boolean);
	return [
		{
			"@context": "https://schema.org",
			"@type": "CreativeWork",
			creator: person(project.owner),
			dateCreated: project.createdAt,
			description: project.tagline.trim() || project.description,
			genre: project.category,
			keywords: project.tags.length > 0 ? project.tags : undefined,
			name: project.title,
			sameAs: sameAs.length > 0 ? sameAs : undefined,
			url: absoluteUrl(path),
		},
		breadcrumbJsonLd([
			{ name: "Home", path: "/" },
			{ name: placeName("/projects"), path: "/projects" },
			{ name: project.title, path },
		]),
	];
}

/** A stack: its tools that still have a page here. */
export function stackJsonLd(
	stack: Pick<SharedStack<unknown>, "description" | "id" | "items" | "title">
) {
	const path = sharedStackPath(stack.id);
	const listed = stack.items.filter((item) => Boolean(item.entry));
	return [
		{
			"@context": "https://schema.org",
			"@type": "ItemList",
			description: stack.description || undefined,
			itemListElement: listed.map((item, index) => ({
				"@type": "ListItem",
				name: item.name,
				position: index + 1,
				url: fullUrl(item.href),
			})),
			name: stack.title,
			numberOfItems: listed.length,
			url: absoluteUrl(path),
		},
		breadcrumbJsonLd([
			{ name: "Home", path: "/" },
			{ name: placeName("/stacks"), path: "/stacks" },
			{ name: stack.title, path },
		]),
	];
}

/** An issue of the newsletter everybody can read. */
export function issueJsonLd(
	issue: Pick<
		PublicIssue,
		"banner" | "preheader" | "sentAt" | "slug" | "subject"
	>
) {
	const path = `/newsletter/${encodeURIComponent(issue.slug)}`;
	const url = absoluteUrl(path);
	const headline =
		clampDescription(issue.subject, HEADLINE_MAX) ?? issue.subject;
	return [
		{
			"@context": "https://schema.org",
			"@type": "Article",
			author: ORGANIZATION,
			datePublished: issue.sentAt ?? undefined,
			description: issue.preheader || undefined,
			headline,
			image: issue.banner ? [issue.banner.url] : undefined,
			mainEntityOfPage: { "@id": url, "@type": "WebPage" },
			publisher: ORGANIZATION,
			url,
		},
		breadcrumbJsonLd([
			{ name: "Home", path: "/" },
			{ name: "Newsletter", path: "/newsletter" },
			{ name: headline, path },
		]),
	];
}
