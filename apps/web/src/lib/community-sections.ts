/**
 * Community sections (stacks, projects, people, events, jobs) open to search one
 * by one, once they have real content: COMMUNITY_MIN_ENTRIES public entries
 * of real people (the API counts them, /api/community/sections, test and
 * example accounts left out). An open section is indexed, listed in the
 * sitemap and shown in the nav. A section with fewer entries is noindex, out
 * of the sitemap and out of the nav, so nobody lands on an empty page.
 */

export const COMMUNITY_MIN_ENTRIES = 3;

export const COMMUNITY_SECTIONS = [
	"stacks",
	"projects",
	"talent",
	"events",
	"jobs",
] as const;
export type CommunitySection = (typeof COMMUNITY_SECTIONS)[number];

export type CommunityCounts = Record<CommunitySection, number>;

/** The list page of each section. */
export const COMMUNITY_SECTION_PATHS: Record<CommunitySection, string> = {
	events: "/events",
	jobs: "/jobs",
	projects: "/projects",
	stacks: "/stacks",
	talent: "/talent",
};

/**
 * Sections that stay in the nav even while closed to search: Stacks is also
 * where your own stack lives.
 */
const ALWAYS_IN_NAV: readonly string[] = [COMMUNITY_SECTION_PATHS.stacks];

/** The counts of an API answer, or null when it is not one. */
export function communityCountsOf(data: unknown): CommunityCounts | null {
	const counts = (data as { counts?: Record<string, unknown> } | null)?.counts;
	if (!counts || typeof counts !== "object") {
		return null;
	}
	const read = {} as CommunityCounts;
	for (const section of COMMUNITY_SECTIONS) {
		const value = counts[section];
		if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
			return null;
		}
		read[section] = value;
	}
	return read;
}

/** Whether a section has enough real entries. Unknown counts keep it closed. */
export function isSectionOpen(
	counts: CommunityCounts | null,
	section: CommunitySection
): boolean {
	return (counts?.[section] ?? 0) >= COMMUNITY_MIN_ENTRIES;
}

/** The list pages of the open sections. */
export function openCommunityPaths(counts: CommunityCounts | null): string[] {
	return COMMUNITY_SECTIONS.filter((section) =>
		isSectionOpen(counts, section)
	).map((section) => COMMUNITY_SECTION_PATHS[section]);
}

/**
 * The pages that are only linked while they have something to show: the
 * community sections and the security incidents (open-nav-data.ts).
 */
const PATHS_WHEN_FILLED: readonly string[] = [
	...Object.values(COMMUNITY_SECTION_PATHS),
	"/security",
];

/**
 * Whether a nav link shows: most always do, a community section and the
 * security incidents only while open (Stacks always, see ALWAYS_IN_NAV).
 */
export function isNavLinkShown(
	href: string,
	openPaths: readonly string[]
): boolean {
	return (
		!PATHS_WHEN_FILLED.includes(href) ||
		ALWAYS_IN_NAV.includes(href) ||
		openPaths.includes(href)
	);
}

/** The nav items that show, in their order. */
export function visibleNav<T extends { href: string }>(
	items: readonly T[],
	openPaths: readonly string[]
): T[] {
	return items.filter((item) => isNavLinkShown(item.href, openPaths));
}

/** Footer columns without the closed sections; a column left empty goes. */
export function visibleColumns<
	C extends { items: readonly { href: string }[] },
>(columns: readonly C[], openPaths: readonly string[]): C[] {
	return columns
		.map((column) => ({
			...column,
			items: visibleNav(column.items, openPaths),
		}))
		.filter((column) => column.items.length > 0);
}

/** Shortest description that counts as real content on a detail page. */
export const MIN_DESCRIPTION = 40;

function hasText(value: string | undefined, min = MIN_DESCRIPTION): boolean {
	return (value?.trim().length ?? 0) >= min;
}

/**
 * Whether a stack page has real content: a known stack with tools, or a
 * stack its owner listed with at least COMMUNITY_MIN_ENTRIES tools. A stack
 * shared as a link only is never indexed.
 */
export function stackHasContent(stack: {
	items: readonly unknown[];
	known?: unknown;
	listed?: boolean;
}): boolean {
	if (stack.known) {
		return stack.items.length > 0;
	}
	return stack.listed === true && stack.items.length >= COMMUNITY_MIN_ENTRIES;
}

/** Whether a project page has real content: a description worth reading. */
export function projectHasContent(project: { description?: string }): boolean {
	return hasText(project.description);
}

/** Whether an event page has real content: not cancelled, and described. */
export function eventHasContent(event: {
	description?: string;
	status?: string;
}): boolean {
	return event.status !== "cancelled" && hasText(event.description);
}
