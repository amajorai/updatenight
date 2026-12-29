/**
 * Looks for the components of the published libraries that show none, with
 * the discovery the bulk command and the GitHub watch use (no AI). A library
 * it finds nothing for goes to the back of the queue with a note, so the next
 * call takes others. Nothing is deleted and no library that shows components
 * is touched.
 */
import type { DiscoveryNetwork } from "../component-libraries/discover.ts";
import {
	type DiscoveryRunOptions,
	runComponentDiscovery,
} from "../component-libraries/run.ts";
import type { EntryModel } from "../component-libraries/sync-rows.ts";
import { emptyLibraries } from "./count-gaps.ts";

/** One library can mean a hundred pages, so a call takes few of them. */
export const DEFAULT_FILL_LIBRARIES = 10;
export const MAX_FILL_LIBRARIES = 50;

export interface FillLibrariesOptions
	extends Pick<DiscoveryRunOptions, "delayMs" | "log" | "now"> {
	dryRun?: boolean;
	limit?: number;
}

export interface FillLibrariesResult {
	/** Libraries that got components, but only drafts: no description, no preview. */
	draftsOnly: number;
	/** Empty libraries when the run began. */
	empty: number;
	/** Libraries that failed; the server log says why. */
	errors: number;
	/** Libraries that show components now. */
	filled: number;
	/** Libraries no source had a component for. */
	notFound: number;
	/** Components published by the run. */
	published: number;
	/** Libraries the run took, or would take in a dry run. */
	taken: number;
}

export async function fillEmptyLibraries(
	Entry: EntryModel,
	network: DiscoveryNetwork,
	options: FillLibrariesOptions = {}
): Promise<FillLibrariesResult> {
	const { ids } = await emptyLibraries(Entry);
	const limit = Math.min(
		options.limit ?? DEFAULT_FILL_LIBRARIES,
		MAX_FILL_LIBRARIES
	);
	const taken = ids.slice(0, limit);
	const result: FillLibrariesResult = {
		draftsOnly: 0,
		empty: ids.length,
		errors: 0,
		filled: 0,
		notFound: 0,
		published: 0,
		taken: taken.length,
	};
	if (options.dryRun || taken.length === 0) {
		return result;
	}
	const now = options.now ?? (() => new Date());
	const run = await runComponentDiscovery(Entry, network, {
		delayMs: options.delayMs,
		libraryIds: taken,
		log: options.log,
		now,
		ref: "directory-gaps",
	});
	for (const { stats } of run.libraries) {
		result.published += stats.published;
		if (stats.published > 0) {
			result.filled++;
		} else if (stats.drafts > 0) {
			result.draftsOnly++;
		} else {
			result.notFound++;
		}
	}
	for (const { error, library } of run.errors) {
		result.errors++;
		// Without the date a failing library would be the first of every call.
		await Entry.updateOne(
			{ kind: "component-library", slug: library },
			{
				$set: {
					componentSyncedAt: now(),
					componentSyncNote: `Discovery failed: ${error}`,
				},
			}
		);
	}
	return result;
}
