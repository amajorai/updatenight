import type { PageResult, ShowcaseProject } from "@updatenight/types";
import {
	type StackCard,
	type StackDirectory,
	sharedStackPath,
} from "@updatenight/types/stack";
import {
	COMMUNITY_MIN_ENTRIES,
	COMMUNITY_SECTION_PATHS,
	projectHasContent,
} from "@/src/lib/community-sections";
import { publicFetch } from "@/src/lib/public-api";
import type { SitemapPath } from "@/src/lib/seo/sitemap";

/**
 * The pages behind the community lists for the sitemap: the same stacks and
 * projects their own pages let search engines index (stackHasContent and
 * projectHasContent), and only while their section is open.
 */

const REVALIDATE_SECONDS = 3600;
/** The most projects the API gives in one page. */
const PROJECTS_PER_PAGE = 30;
/** Stops a list that never ends. */
const MAX_PAGES = 50;
const PRIORITY = "0.5";

const stackPath = (stack: StackCard): SitemapPath => ({
	lastmod: stack.updatedAt,
	path: sharedStackPath(stack.id),
	priority: PRIORITY,
});

async function stackPaths(): Promise<SitemapPath[]> {
	const paths: SitemapPath[] = [];
	let before: string | undefined;
	for (let page = 0; page < MAX_PAGES; page += 1) {
		const query = before ? `?${new URLSearchParams({ before })}` : "";
		const list = await publicFetch<StackDirectory>(`/api/stacks${query}`, {
			revalidate: REVALIDATE_SECONDS,
		});
		paths.push(
			...list.known.filter((stack) => stack.itemCount > 0).map(stackPath),
			...list.community
				.filter((stack) => stack.itemCount >= COMMUNITY_MIN_ENTRIES)
				.map(stackPath)
		);
		before = list.nextBefore;
		if (!before) {
			break;
		}
	}
	return paths;
}

async function projectPaths(): Promise<SitemapPath[]> {
	const paths: SitemapPath[] = [];
	for (let page = 1; page <= MAX_PAGES; page += 1) {
		const query = new URLSearchParams({
			limit: String(PROJECTS_PER_PAGE),
			page: String(page),
		});
		const { items, total } = await publicFetch<PageResult<ShowcaseProject>>(
			`/api/community/projects?${query}`,
			{ revalidate: REVALIDATE_SECONDS }
		);
		paths.push(
			...items.filter(projectHasContent).map((project) => ({
				lastmod: project.createdAt,
				path: `/projects/${encodeURIComponent(project.id)}`,
				priority: PRIORITY,
			}))
		);
		if (items.length === 0 || page * PROJECTS_PER_PAGE >= total) {
			break;
		}
	}
	return paths;
}

/** A list that cannot be read is left out until the next rebuild. */
async function whenOpen(
	open: boolean,
	read: () => Promise<SitemapPath[]>
): Promise<SitemapPath[]> {
	if (!open) {
		return [];
	}
	try {
		return await read();
	} catch {
		return [];
	}
}

/** The stacks and projects of the open sections (their list pages). */
export async function loadCommunitySitemap(
	openPaths: readonly string[]
): Promise<SitemapPath[]> {
	const [stacks, projects] = await Promise.all([
		whenOpen(openPaths.includes(COMMUNITY_SECTION_PATHS.stacks), stackPaths),
		whenOpen(
			openPaths.includes(COMMUNITY_SECTION_PATHS.projects),
			projectPaths
		),
	]);
	return [...stacks, ...projects];
}
