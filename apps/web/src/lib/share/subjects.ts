import type { ArticleCard } from "@updatenight/types";
import { postExcerpt } from "@/src/components/community/thread/thread-model";
import { postPagePath } from "@/src/lib/articles";
import { newsItemPath } from "@/src/lib/news";
import type { ShareSubject } from "./captions";

/** Longest piece of a post's text a caption starts from; each network cuts it further. */
const POST_TEXT_MAX = 700;

/**
 * A post or a reply in Share Studio: its words, by its author. An article is
 * its title, and links to its own page.
 */
export function postShareSubject(post: {
	article?: ArticleCard;
	author: { name: string };
	body: string;
	id: string;
}): ShareSubject {
	return {
		byline: post.author.name,
		card: `/og/post/${post.id}`,
		kind: "post",
		path: postPagePath(post),
		text: post.article?.title ?? postExcerpt(post.body, POST_TEXT_MAX),
		title: post.author.name,
	};
}

/** The catalog kinds with a card of their own at `/og/<kind>/<slug>`. */
export type EntryShareKind = "library" | "mcp" | "skill" | "tool";

const ENTRY_PATHS: Record<EntryShareKind, string> = {
	library: "/libraries",
	mcp: "/mcp",
	skill: "/skills",
	tool: "/tools",
};

/** A tool, skill, MCP server or library: its name, tagline and maker. */
export function entryShareSubject(
	kind: EntryShareKind,
	entry: {
		brand?: { name?: string } | null;
		name: string;
		slug: string;
		tagline?: string;
	}
): ShareSubject {
	const slug = encodeURIComponent(entry.slug);
	return {
		byline: entry.brand?.name,
		card: `/og/${kind}/${slug}`,
		kind,
		path: `${ENTRY_PATHS[kind]}/${slug}`,
		text: entry.tagline,
		title: entry.name,
	};
}

/** A project: its title and tagline, by the person who built it. */
export function projectShareSubject(project: {
	id: string;
	owner: { name: string };
	tagline?: string;
	title: string;
}): ShareSubject {
	const id = encodeURIComponent(project.id);
	return {
		byline: project.owner.name,
		card: `/og/project/${id}`,
		kind: "project",
		path: `/projects/${id}`,
		text: project.tagline,
		title: project.title,
	};
}

/** A builder's profile: their name and the line they describe themselves with. */
export function personShareSubject(profile: {
	displayName: string;
	handle: string;
	headline?: string;
}): ShareSubject {
	const handle = encodeURIComponent(profile.handle);
	return {
		card: `/og/person/${handle}`,
		kind: "person",
		path: `/people/${handle}`,
		text: profile.headline,
		title: profile.displayName,
	};
}

/** A news story in Share Studio: headline, summary and the outlet it is from. */
export function newsShareSubject(story: {
	_id: string;
	outlet?: { name?: string } | null;
	sourceName: string;
	summary?: string;
	title: string;
}): ShareSubject {
	return {
		byline: story.outlet?.name || story.sourceName,
		card: `/og/news/${story._id}`,
		kind: "news",
		path: newsItemPath(story._id),
		text: story.summary,
		title: story.title,
	};
}
