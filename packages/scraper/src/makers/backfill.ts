/**
 * Links the tools that have no maker yet: every tool the AI named no
 * publisher for, and any written while the lookup failed. Components
 * belong to their component library and are left alone, and so are
 * archived entries, which no page shows. A maker that has no profile yet
 * gets one only for a published tool: drafts alone would make a public
 * profile with nothing on it, so a group of drafts only joins a maker that
 * exists, or waits for a later run once one of its tools is published.
 * A news outlet that drafts joined keeps its news mark until one of its
 * tools is published; each run takes the mark off those that have one now.
 * Safe to run again: a linked tool is left alone.
 */
import type { Model } from "../bulk/deps.ts";
import { errorMessage } from "../error-text.ts";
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
} from "../outlets/sweep-parts.ts";
import { makerNameOf, makerOf, type NoMakerReason } from "./maker-key.ts";
import type { MakerLinker, MakerTool, ToolMakerCounts } from "./maker-link.ts";

export interface MakerBackfillDeps {
	Entry: Model;
	log: (line: string) => void;
	makers: MakerLinker;
}

/**
 * The counts of the link loop for tools and makers; `skipped` are the makers
 * left without a profile, since they have drafts only and none exists.
 * `unmarked` are the news outlets that turned tool makers in the run, as a
 * published tool joined them or at the end step, and `errors` counts the
 * failures of both steps.
 */
export interface MakerBackfillResult
	extends SweepCounts,
		Pick<ToolMakerCounts, "unmarked"> {
	/** Why the unlinked tools have none, by reason. */
	reasons: Partial<Record<NoMakerReason, number>>;
	/** Tools without a maker when the run began. */
	tools: number;
	/** Tools whose addresses name no maker. */
	unlinked: number;
}

/** A tool as the sweep reads it. */
type ToolRow = MakerTool & { _id: unknown };

interface MakerGroup extends SweepGroup {
	/** At least one of its tools is published. */
	published: boolean;
}

/** The tools the sweep links: not components, not archived, no maker. */
export const TOOLS_WITHOUT_MAKER = {
	kind: { $ne: "component" },
	status: { $ne: "archived" },
	brandId: { $exists: false },
};

/** The tools whose page shows their maker: published, not components, linked. */
const PUBLISHED_WITH_MAKER = {
	kind: { $ne: "component" },
	status: "published",
	brandId: { $exists: true },
};

function groupTools(tools: readonly ToolRow[]) {
	const groups = new Map<string, MakerGroup>();
	const reasons: Partial<Record<NoMakerReason, number>> = {};
	let unlinked = 0;
	for (const tool of tools) {
		const found = makerOf(tool);
		if (!("ref" in found)) {
			reasons[found.reason] = (reasons[found.reason] ?? 0) + 1;
			unlinked++;
			continue;
		}
		const { ref } = found;
		const group = addToGroup(
			groups,
			ref,
			tool._id,
			() => ({ ...emptyGroup(ref), published: false }),
			makerNameOf(ref, tool.name)
		);
		group.published ||= tool.status === "published";
	}
	return { groups, reasons, unlinked };
}

/**
 * A draft that joined a news outlet and was published since makes that
 * outlet a tool maker. Run after the links, so a dry run, which writes no
 * link, sees only what earlier runs linked. Never throws: the tools are
 * linked already, so a failed read counts as one error and is logged, and
 * the next run tries again. The step runs on no ids then, since it also
 * hands back the outlets the link loop unmarked.
 */
async function markToolMakers(
	deps: MakerBackfillDeps,
	options: SweepOptions
): Promise<ToolMakerCounts> {
	let errors = 0;
	const failed = (error: unknown) => {
		errors++;
		deps.log(`makers: the news marks were not checked: ${errorMessage(error)}`);
	};
	const published: unknown[] = await deps.Entry.distinct(
		"brandId",
		PUBLISHED_WITH_MAKER
	).catch((error: unknown) => {
		failed(error);
		return [];
	});
	try {
		const counts = await deps.makers.toolMakers(published, options);
		return { ...counts, errors: counts.errors + errors };
	} catch (error) {
		failed(error);
		return { errors, unmarked: 0 };
	}
}

export async function linkEntryMakers(
	deps: MakerBackfillDeps,
	options: SweepOptions = {}
): Promise<MakerBackfillResult> {
	const { Entry, makers } = deps;
	const tools = await readUnlinked<ToolRow>(
		Entry,
		TOOLS_WITHOUT_MAKER,
		{ homepageUrl: 1, name: 1, repoUrl: 1, status: 1 },
		options.limit
	);
	// Grouped in tool order, so a tie of names goes to the oldest tool.
	const { groups, reasons, unlinked } = groupTools(tools);
	const all = [...groups.values()];
	// The groups that may make a maker go first, so a group of drafts finds
	// what this run made.
	const counts = await linkGroups(
		[
			...inRounds(all.filter((group) => group.published)),
			...inRounds(all.filter((group) => !group.published)),
		],
		{
			label: "makers",
			log: deps.log,
			model: Entry,
			publisherFor: (group) => {
				const name = commonName(group.names);
				return group.published
					? makers.makerFor(group.ref, name)
					: makers.knownMaker(group.ref, name);
			},
		},
		options
	);
	const marks = await markToolMakers(deps, options);
	const result: MakerBackfillResult = {
		tools: tools.length,
		unlinked,
		reasons,
		...counts,
		errors: counts.errors + marks.errors,
		unmarked: marks.unmarked,
	};
	const why = Object.entries(reasons)
		.map(([reason, count]) => `${count} ${reason}`)
		.join(", ");
	deps.log(
		`makers${options.dryRun ? " (dry run)" : ""}: ${result.tools} tools without a maker, ${result.linked} linked to ${result.created + result.matched} makers (${result.created} new, ${result.matched} existing publishers), ${result.skipped} makers of drafts only left for later, ${result.unlinked} without a maker in their addresses${why ? ` (${why})` : ""}, ${result.unmarked} news outlets now tool makers, ${result.errors} errors`
	);
	return result;
}

/** The sweep against the real database, for the command line and the cron route. */
export async function runMakerBackfill(
	options: SweepOptions = {}
): Promise<MakerBackfillResult> {
	const { connectMongo, Entry } = await import("@updatenight/db");
	const { loadMakerLinker } = await import("./maker-link.ts");
	await connectMongo();
	const log = (line: string) => console.log(line);
	return linkEntryMakers(
		{ Entry, log, makers: await loadMakerLinker(log, options) },
		options
	);
}
