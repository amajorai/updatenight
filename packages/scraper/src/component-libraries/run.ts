/**
 * Runs component discovery over libraries: the bulk command, the GitHub
 * watch and the API cron route all come through here.
 */
import { errorText } from "../error-text.ts";
import { sleep } from "../sleep.ts";
import {
	type DiscoveryNetwork,
	type DiscoveryRunState,
	type DiscoverySource,
	discoverLibraryComponents,
	enrichComponents,
} from "./discover.ts";
import {
	type EntryModel,
	LIBRARY_FIELDS,
	type LibraryRow,
	type SyncStats,
	syncLibraryComponents,
} from "./sync.ts";

/** Libraries discovered at once. Each one also reads up to three pages at once. */
export const LIBRARY_CONCURRENCY = 3;
export const LIBRARY_DELAY_MS = 750;

export interface LibrarySyncResult {
	library: string;
	notes: string[];
	source: DiscoverySource | "none";
	stats: SyncStats;
}

/** Discovers, enriches and writes the components of one library. */
export async function syncOneLibrary(
	Entry: EntryModel,
	library: LibraryRow,
	network: DiscoveryNetwork,
	state: DiscoveryRunState,
	options: { now: Date; ref?: string }
): Promise<LibrarySyncResult> {
	const discovery = await discoverLibraryComponents(
		{
			description: library.description,
			docsUrl: library.docsUrl,
			homepageUrl: library.homepageUrl,
			repoUrl: library.repoUrl,
		},
		network,
		state
	);
	const components =
		discovery.source === "none"
			? []
			: await enrichComponents(
					{
						description: library.description,
						docsUrl: library.docsUrl,
						homepageUrl: library.homepageUrl,
					},
					discovery.components,
					network,
					discovery.source
				);
	const stats = await syncLibraryComponents(
		Entry,
		library,
		{
			components,
			notes: discovery.notes,
			source: discovery.source,
			unread: discovery.unread,
		},
		options
	);
	return {
		library: library.slug,
		notes: discovery.notes,
		source: discovery.source,
		stats,
	};
}

/**
 * Runs `work` over `items`, `concurrency` at a time, with a short pause
 * after each item in each lane.
 */
export async function runLanes<T>(
	items: readonly T[],
	concurrency: number,
	delayMs: number,
	work: (item: T) => Promise<void>
): Promise<void> {
	let next = 0;
	const lane = async () => {
		while (next < items.length) {
			const item = items[next++] as T;
			await work(item);
			if (delayMs > 0 && next < items.length) {
				await sleep(delayMs);
			}
		}
	};
	await Promise.all(
		Array.from(
			{ length: Math.max(1, Math.min(concurrency, items.length)) },
			lane
		)
	);
}

export interface DiscoveryRunOptions {
	concurrency?: number;
	delayMs?: number;
	/** Only these libraries. */
	libraryIds?: readonly unknown[];
	librarySlug?: string;
	limit?: number;
	log?: (line: string) => void;
	now?: () => Date;
	/** Only libraries with no components found yet (never synced or "none"). */
	onlyMissing?: boolean;
	ref?: string;
}

export interface DiscoveryRunResult {
	bySource: Record<string, number>;
	errors: Array<{ library: string; error: string }>;
	libraries: LibrarySyncResult[];
}

/**
 * Discovery for many libraries, the ones synced longest ago first. One
 * failing library is recorded and does not stop the run.
 */
export async function runComponentDiscovery(
	Entry: EntryModel,
	network: DiscoveryNetwork,
	options: DiscoveryRunOptions = {}
): Promise<DiscoveryRunResult> {
	const now = options.now ?? (() => new Date());
	const log = options.log ?? (() => undefined);
	const filter: Record<string, unknown> = {
		kind: "component-library",
		status: { $ne: "archived" },
	};
	if (options.libraryIds) {
		filter._id = { $in: options.libraryIds };
	}
	if (options.librarySlug) {
		filter.slug = options.librarySlug;
	}
	if (options.onlyMissing) {
		filter.$or = [
			{ componentSource: { $exists: false } },
			{ componentSource: "none" },
		];
	}
	let query = Entry.find(filter)
		.select(LIBRARY_FIELDS)
		.sort({ componentSyncedAt: 1, _id: 1 });
	if (options.limit) {
		query = query.limit(options.limit);
	}
	const libraries: LibraryRow[] = await query.lean();
	log(`components: ${libraries.length} libraries`);
	const state: DiscoveryRunState = {};
	const result: DiscoveryRunResult = {
		bySource: {},
		errors: [],
		libraries: [],
	};
	await runLanes(
		libraries,
		options.concurrency ?? LIBRARY_CONCURRENCY,
		options.delayMs ?? LIBRARY_DELAY_MS,
		async (library) => {
			try {
				const synced = await syncOneLibrary(Entry, library, network, state, {
					now: now(),
					ref: options.ref,
				});
				result.libraries.push(synced);
				result.bySource[synced.source] =
					(result.bySource[synced.source] ?? 0) + 1;
				const { stats } = synced;
				log(
					`components: ${library.slug} ${synced.source} created ${stats.created}, updated ${stats.updated}, merged ${stats.merged}, published ${stats.published}, drafts ${stats.drafts}, missing ${stats.missing}${synced.source === "none" ? ` (${synced.notes.join("; ")})` : ""}`
				);
			} catch (error) {
				const message = errorText(error, 300);
				result.errors.push({
					library: library.slug,
					error: message,
				});
				log(`components: ${library.slug} failed: ${message}`);
			}
		}
	);
	return result;
}
