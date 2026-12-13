import {
	type CommunityCounts,
	type CommunitySection,
	communityCountsOf,
	isSectionOpen,
	openCommunityPaths,
} from "./community-sections";
import { NO_INDEX } from "./site";

/**
 * Reads the community section counts from the API. Every page asks (the nav
 * is in the root layout), so the answer is kept for a minute in this server
 * process and the read gives up after a short wait. When the API cannot
 * answer, the last answer stands; with none yet, every section is closed.
 */
const KEEP_MS = 60_000;
const WAIT_MS = 1500;

let known: { at: number; counts: CommunityCounts | null } | null = null;
let pending: Promise<CommunityCounts | null> | null = null;

async function askApi(): Promise<CommunityCounts | null> {
	try {
		const res = await fetch(
			`${process.env.NEXT_PUBLIC_SERVER_URL}/api/community/sections`,
			{ cache: "no-store", signal: AbortSignal.timeout(WAIT_MS) }
		);
		if (!res.ok) {
			return null;
		}
		return communityCountsOf(await res.json());
	} catch {
		return null;
	}
}

export async function loadCommunityCounts(): Promise<CommunityCounts | null> {
	if (known && Date.now() - known.at < KEEP_MS) {
		return known.counts;
	}
	pending ??= askApi()
		.then((counts) => {
			known = { at: Date.now(), counts: counts ?? known?.counts ?? null };
			return known.counts;
		})
		.finally(() => {
			pending = null;
		});
	return await pending;
}

/** Forgets the kept counts. For tests. */
export function resetCommunityCounts(): void {
	known = null;
	pending = null;
}

/** The list pages of the sections open to search and the nav. */
export async function loadOpenCommunityPaths(): Promise<string[]> {
	return openCommunityPaths(await loadCommunityCounts());
}

/** Whether a section is open to search now. */
export async function isCommunitySectionOpen(
	section: CommunitySection
): Promise<boolean> {
	return isSectionOpen(await loadCommunityCounts(), section);
}

/** The robots of a section's list page: indexed only while it is open. */
export async function sectionRobots(
	section: CommunitySection
): Promise<typeof NO_INDEX | undefined> {
	return (await isCommunitySectionOpen(section)) ? undefined : NO_INDEX;
}
