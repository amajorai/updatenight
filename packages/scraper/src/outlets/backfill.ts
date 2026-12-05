/**
 * Links the news stories that have no outlet yet: every story stored before
 * outlets existed, and any story written without one since (the admin form
 * when a lookup failed). Safe to run again: a linked story is left alone.
 */
import type { Model } from "../bulk/deps.ts";
import { runPool } from "../bulk/run-pool.ts";
import type { OutletRef } from "./outlet-key.ts";
import type { OutletLinker } from "./outlet-link.ts";
import { outletName } from "./outlet-name.ts";
import {
	addToGroup,
	commonName,
	emptyGroup,
	inRounds,
	linkGroups,
	readUnlinked,
	type SweepCounts,
	type SweepGroup,
	type SweepOptions,
} from "./sweep-parts.ts";

export interface OutletBackfillDeps {
	log: (line: string) => void;
	News: Model;
	outlets: OutletLinker;
}

/**
 * The counts of the link loop for stories and outlets. Every story with an
 * outlet in its address gets one, so none is skipped.
 */
export interface OutletBackfillResult extends Omit<SweepCounts, "skipped"> {
	/** Stories without an outlet when the run began. */
	stories: number;
	/** Stories whose address names no outlet. */
	unlinked: number;
}

interface Story {
	_id: unknown;
	sourceName?: string;
	sourceUrl?: string;
}

const LOOKUPS_AT_ONCE = 4;
/** What the platform itself calls an account outweighs any story. */
const PLATFORM_NAME_WEIGHT = 1000;

async function groupStories(
	stories: readonly Story[],
	outlets: OutletLinker
): Promise<{ groups: Map<string, SweepGroup>; unlinked: number }> {
	const groups = new Map<string, SweepGroup>();
	let unlinked = 0;
	const found = new Array<{ name?: string; ref: OutletRef | null }>(
		stories.length
	);
	await runPool(
		stories,
		LOOKUPS_AT_ONCE,
		async (story, i) => {
			found[i] = await outlets
				.refFor(story.sourceUrl ?? "")
				.catch(() => ({ ref: null }));
		},
		() => false
	);
	// Grouped in story order, so a tie of names goes to the oldest story.
	for (const [i, story] of stories.entries()) {
		const ref = found[i]?.ref;
		if (!ref) {
			unlinked++;
			continue;
		}
		const platformName = found[i]?.name;
		addToGroup(
			groups,
			ref,
			story._id,
			() => emptyGroup(ref),
			platformName ?? outletName(ref, story.sourceName ?? ""),
			platformName ? PLATFORM_NAME_WEIGHT : 1
		);
	}
	return { groups, unlinked };
}

export async function linkNewsOutlets(
	deps: OutletBackfillDeps,
	options: SweepOptions = {}
): Promise<OutletBackfillResult> {
	const { News, outlets } = deps;
	const stories = await readUnlinked<Story>(
		News,
		{ brandId: { $exists: false } },
		{ sourceName: 1, sourceUrl: 1 },
		options.limit
	);
	const { groups, unlinked } = await groupStories(stories, outlets);
	const { created, errors, linked, matched } = await linkGroups(
		inRounds(groups.values()),
		{
			label: "outlets",
			log: deps.log,
			model: News,
			publisherFor: (group) =>
				outlets.outletFor(group.ref, commonName(group.names)),
		},
		options
	);
	const result: OutletBackfillResult = {
		stories: stories.length,
		linked,
		unlinked,
		created,
		matched,
		errors,
	};
	deps.log(
		`outlets${options.dryRun ? " (dry run)" : ""}: ${result.stories} stories without an outlet, ${result.linked} linked to ${result.created + result.matched} outlets (${result.created} new, ${result.matched} existing publishers), ${result.unlinked} without an outlet in their address, ${result.errors} errors`
	);
	return result;
}

/** The sweep against the real database and network, for the command line and the cron route. */
export async function runOutletBackfill(
	options: SweepOptions = {}
): Promise<OutletBackfillResult> {
	const { connectMongo, News } = await import("@updatenight/db");
	const { loadOutletLinker } = await import("./outlet-link.ts");
	await connectMongo();
	const log = (line: string) => console.log(line);
	return linkNewsOutlets(
		{ News, log, outlets: await loadOutletLinker(log, options) },
		options
	);
}
