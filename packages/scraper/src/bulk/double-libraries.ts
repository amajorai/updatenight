/**
 * The merge of a component library that is listed twice, with the component
 * pages of both (issue #706, a part of double-entries.ts). A component that
 * only the repeat has moves to the library that stays. One that both have is
 * archived in the repeat, and what points to it goes to the one that stays
 * (double-refs.ts). The repeat itself comes last, so a run that stopped half
 * way is found again and goes on where it was.
 */
import {
	fillOf,
	type KeepFill,
	type NamedMerge,
	type NamedPlan,
	planNamedMerges,
} from "@updatenight/db/dedupe-named";
import type { EntryPlan, PlanEntry } from "@updatenight/db/dedupe-plan";
import { Entry } from "@updatenight/db/models/entry.model";
import { entryDedupeKeys } from "@updatenight/types/entry-dedupe";
import { entryPagePath } from "@updatenight/types/entry-path";
import {
	type Change,
	countUses,
	loadUses,
	type Pair,
	type Place,
	planUses,
	type Row,
	type Uses,
	writeChange,
} from "./double-refs.ts";

const COMPONENT_FIELDS =
	"kind slug name status componentSlug componentLibrarySlug parentLibraryId duplicateOf viewCount publishedAt componentSyncNote tagline description docsUrl installSnippet componentPreview ogImage";
const LIBRARY = "component-library";

/** What the component that stays takes over when it has none. */
const FILLED_WHEN_EMPTY = [
	"tagline",
	"description",
	"docsUrl",
	"installSnippet",
	"componentPreview",
	"ogImage",
];

export interface LibraryStore {
	/** Archives a repeat; the entry that stays gets its views and `patch`. */
	archive: (repeat: Row, keepId: string, patch: Row) => Promise<boolean>;
	change: (change: Change) => Promise<void>;
	/** Every component of these libraries, whatever its status. */
	components: (libraryIds: readonly string[]) => Promise<Row[]>;
	move: (component: Row, to: PlanEntry) => Promise<void>;
	uses: (ids: readonly string[]) => Promise<Uses>;
}

export const libraryStore: LibraryStore = {
	archive: async (repeat, keepId, patch) => {
		const views = repeat.viewCount ?? 0;
		// One command for both, so a stop cannot lose the views of the repeat.
		const { modifiedCount } = await Entry.bulkWrite([
			{
				updateOne: {
					filter: { _id: repeat._id, duplicateOf: { $exists: false } },
					update: {
						$set: { duplicateOf: keepId, status: "archived" },
						$unset: { dedupeKeys: 1 },
					},
				},
			},
			{
				updateOne: {
					filter: { _id: keepId },
					timestamps: false,
					update: { $inc: { viewCount: views }, ...patch },
				},
			},
		]);
		return modifiedCount > 0;
	},
	change: writeChange,
	components: async (libraryIds) =>
		await Entry.find({
			kind: "component",
			parentLibraryId: { $in: [...libraryIds] },
		})
			.select(COMPONENT_FIELDS)
			.sort({ componentSlug: 1, _id: 1 })
			.lean<Row[]>(),
	move: async (component, to) => {
		await Entry.updateOne(
			{ _id: component._id, parentLibraryId: component.parentLibraryId },
			{ $set: { componentLibrarySlug: to.slug, parentLibraryId: to._id } },
			{ timestamps: false }
		);
	},
	uses: loadUses,
};

export interface LibraryMerge {
	fill: KeepFill;
	keep: PlanEntry;
	repeats: PlanEntry[];
}

/**
 * The named groups that are component libraries, and the rest. A repeat that
 * an earlier run archived still belongs to its group here.
 */
export function planNamedLibraries(
	entries: readonly PlanEntry[],
	plan: EntryPlan,
	asked: readonly NamedMerge[]
): {
	ready: LibraryMerge[];
	refused: NamedPlan["refused"];
	rest: NamedMerge[];
} {
	const out = {
		ready: [] as LibraryMerge[],
		refused: [] as NamedPlan["refused"],
		rest: [] as NamedMerge[],
	};
	const libraries = new Map(
		entries
			.filter(({ kind }) => kind === LIBRARY)
			.map((entry) => [entry.slug, entry] as const)
	);
	for (const named of asked) {
		const keep = libraries.get(named.keep);
		const repeats = named.repeats.flatMap((slug) => libraries.get(slug) ?? []);
		if (!keep || repeats.length < named.repeats.length) {
			out.rest.push(named);
			continue;
		}
		const open = repeats
			.filter((entry) => entry.duplicateOf !== keep._id)
			.map(({ slug }) => slug);
		const { refused } =
			open.length > 0
				? planNamedMerges(plan, [{ keep: keep.slug, repeats: open }], {
						components: true,
					})
				: { refused: [] };
		const reason =
			refused[0]?.reason ??
			(keep.status === "published" ? null : `${keep.slug} is not published`);
		if (reason) {
			out.refused.push({ asked: named, reason });
		} else {
			out.ready.push({ fill: fillOf(keep, repeats), keep, repeats });
		}
	}
	return out;
}

interface DoubleComponent {
	done: boolean;
	keep: Row;
	/** What the one that stays gets besides the views. */
	patch: Row;
	repeat: Row;
}

export interface ComponentPlan {
	/** Public in a repeat, but archived by a person in the one that stays. */
	blocked: string[];
	doubles: DoubleComponent[];
	moves: Row[];
	onlyKept: Row[];
}

/** Empty fields, and the page when only the repeat has a public one. */
function patchOf(keep: Row, repeat: Row, now: Date): Row {
	const $set: Row = {};
	for (const field of FILLED_WHEN_EMPTY) {
		if (!keep[field] && repeat[field]) {
			$set[field] = repeat[field];
		}
	}
	const publish = repeat.status === "published" && keep.status === "draft";
	if (publish) {
		$set.status = "published";
		$set.publishedAt = keep.publishedAt ?? now;
	}
	return {
		...(Object.keys($set).length > 0 ? { $set } : {}),
		...(publish ? { $unset: { componentSyncNote: 1 } } : {}),
	};
}

/** Which component goes where, by its name in the address. */
export function planComponents(
	{ keep, repeats }: Pick<LibraryMerge, "keep" | "repeats">,
	rows: readonly Row[],
	now = new Date()
): ComponentPlan {
	const of = (library: PlanEntry) =>
		rows.filter((row) => String(row.parentLibraryId) === library._id);
	const kept = new Map<string, Row>(
		of(keep).map((row) => [row.componentSlug, row])
	);
	const plan: ComponentPlan = {
		blocked: [],
		doubles: [],
		moves: [],
		onlyKept: [],
	};
	const both = new Set<string>();
	for (const row of repeats.flatMap(of)) {
		const slug: string = row.componentSlug;
		const twin = kept.get(slug);
		if (row.duplicateOf) {
			// Archived by an earlier run, or long ago into something else.
			if (twin && String(row.duplicateOf) === String(twin._id)) {
				both.add(slug);
				plan.doubles.push({ done: true, keep: twin, patch: {}, repeat: row });
			}
		} else if (!twin) {
			kept.set(slug, row);
			both.add(slug);
			plan.moves.push(row);
		} else if (twin.status === "archived" && row.status === "published") {
			both.add(slug);
			plan.blocked.push(slug);
		} else {
			both.add(slug);
			const patch = patchOf(twin, row, now);
			plan.doubles.push({ done: false, keep: twin, patch, repeat: row });
		}
	}
	plan.onlyKept = of(keep).filter((row) => !both.has(row.componentSlug));
	return plan;
}

/** All that a merge changes in a library, as it was: what an undo needs. */
export function oldValues(
	entry: PlanEntry,
	news: readonly string[] = []
): string {
	return JSON.stringify({
		_id: entry._id,
		dedupeKeys: entry.dedupeKeys,
		description: entry.description,
		docsUrl: entry.docsUrl,
		homepageUrl: entry.homepageUrl,
		name: entry.name,
		news,
		repoUrl: entry.repoUrl,
		status: entry.status,
		tagline: entry.tagline,
		viewCount: entry.viewCount,
	});
}

const placeOf = (row: Row, library?: PlanEntry): Place => ({
	href: entryPagePath(
		library ? { ...row, componentLibrarySlug: library.slug } : row
	),
	id: String(row._id),
	slug: row.slug,
});

const words = (counts: Record<string, number>) =>
	Object.entries(counts)
		.map(([name, count]) => `${name} ${count}`)
		.join(", ") || "nothing";

const named = (rows: readonly Row[]) =>
	`${rows.length}${rows.length > 0 ? `: ${rows.map((row) => row.componentSlug).join(", ")}` : ""}`;

interface Context {
	label: string;
	log: (line: string) => void;
	write: boolean;
}

/** What is where, and what points to each entry and component. */
function report(
	{ keep, repeats }: LibraryMerge,
	plan: ComponentPlan,
	uses: Uses,
	log: (line: string) => void
) {
	const count = (...rows: Row[]) =>
		countUses(
			uses,
			rows.map((row) => String(row._id))
		);
	const open = plan.doubles.filter(({ done }) => !done);
	log(`  on both ${named(open.map(({ repeat }) => repeat))}`);
	log(`  only on a repeat, moves to ${keep.slug} ${named(plan.moves)}`);
	log(`  only on ${keep.slug} ${named(plan.onlyKept)}`);
	if (open.length < plan.doubles.length) {
		log(`  archived by an earlier run ${plan.doubles.length - open.length}`);
	}
	for (const library of [keep, ...repeats]) {
		log(`  points to ${library.slug}: ${words(count(library))}`);
	}
	let quiet = 0;
	const line = (slug: string, text: string, rows: Row[]) => {
		if (Object.keys(count(...rows)).length > 0) {
			log(`  ${slug} (${text}`);
		} else {
			quiet++;
		}
	};
	for (const { done, keep: stays, patch, repeat } of plan.doubles) {
		const shown = patch.$set?.status ? ", its draft becomes public" : "";
		line(
			repeat.componentSlug,
			`${done ? "done" : "both"}${shown}): ${keep.slug}: ${words(count(stays))}; repeat: ${words(count(repeat))}`,
			[stays, repeat]
		);
	}
	for (const row of plan.moves) {
		line(row.componentSlug, `moves): ${words(count(row))}`, [row]);
	}
	for (const row of plan.onlyKept) {
		line(row.componentSlug, `stays): ${words(count(row))}`, [row]);
	}
	log(`  nothing points to the other ${quiet} components`);
	const gone = [...repeats, ...plan.doubles.map(({ repeat }) => repeat)];
	log(`  points to what gets archived: ${words(count(...gone))}`);
}

/** Why this group is left alone, or null. */
function reasonToWait(
	{ keep, repeats }: LibraryMerge,
	plan: ComponentPlan,
	uses: Uses
): string | null {
	if (plan.blocked.length > 0) {
		return `archived in ${keep.slug} but public in a repeat, restore the first or archive the second: ${plan.blocked.join(", ")}`;
	}
	const gone = [...repeats, ...plan.doubles.map(({ repeat }) => repeat)];
	const paid = gone.filter(({ _id }) =>
		(uses.get("sponsorships")?.get(String(_id)) ?? []).some(
			({ status }) => status === "active"
		)
	);
	return paid.length > 0
		? `a sponsorship runs on ${paid.map(({ slug }) => slug).join(", ")}`
		: null;
}

interface Step extends DoubleComponent {
	changes: Change[];
}

/** Every pair with its writes: the components first, the libraries last. */
function stepsOf(
	{ keep, repeats }: LibraryMerge,
	plan: ComponentPlan,
	uses: Uses
): { same: number; steps: Step[] } {
	let same = 0;
	const stepOf = (double: DoubleComponent, pair: Pair): Step => {
		const planned = planUses(uses, pair);
		same += planned.same;
		return { ...double, changes: planned.changes };
	};
	const steps = [
		...plan.doubles.map((double) =>
			stepOf(double, {
				done: double.done,
				from: placeOf(double.repeat),
				to: placeOf(double.keep, keep),
			})
		),
		...repeats.map((repeat) => {
			const done = Boolean(repeat.duplicateOf);
			const pair = { done, from: placeOf(repeat), to: placeOf(keep) };
			return stepOf({ done, keep, patch: {}, repeat }, pair);
		}),
	];
	return { same, steps };
}

/** The line of a component before it changes, with the fields that change. */
function wasLine(row: Row, patch: Row = {}): string {
	const changed = Object.keys({ ...patch.$set, ...patch.$unset });
	return `  was component ${row.componentSlug} ${JSON.stringify({
		_id: row._id,
		componentLibrarySlug: row.componentLibrarySlug,
		parentLibraryId: row.parentLibraryId,
		status: row.status,
		viewCount: row.viewCount,
		...Object.fromEntries(changed.map((field) => [field, row[field] ?? null])),
	})}`;
}

async function writeSteps(
	store: LibraryStore,
	keep: PlanEntry,
	steps: readonly Step[],
	log: (line: string) => void
): Promise<number> {
	let libraries = 0;
	for (const { changes, done, keep: stays, patch, repeat } of steps) {
		// Each line goes out before its write, so a stop leaves none without.
		for (const change of changes) {
			log(`  was ${change.reference} ${change.was}`);
			await store.change(change);
		}
		if (done) {
			continue;
		}
		if (stays !== keep) {
			log(wasLine(stays, patch));
			log(wasLine(repeat));
		}
		const archived = await store.archive(repeat, String(stays._id), patch);
		libraries += stays === keep && archived ? 1 : 0;
	}
	return libraries;
}

/** Whether the keys the repeats gave up are not with the kept one yet. */
function lacksKeys({ fill, keep }: LibraryMerge): boolean {
	const held = new Set(keep.dedupeKeys);
	const keys = entryDedupeKeys({ ...keep, ...fill }) ?? [];
	return keys.some((key) => !held.has(key));
}

export async function runLibraryMerge(
	store: LibraryStore,
	merge: LibraryMerge,
	fillKeep: (keep: PlanEntry, fill: KeepFill) => Promise<void>,
	{ label, log, write }: Context
): Promise<{ archived: number; merged: number; refused: number }> {
	const { fill, keep, repeats } = merge;
	const name = `${keep.kind}/${keep.slug}`;
	log(
		`${label}: ${name} <- ${repeats.map(({ slug }) => slug).join(", ")}, takes over ${JSON.stringify(fill)}`
	);
	for (const library of [keep, ...repeats]) {
		log(`  was ${library.slug} ${oldValues(library)}`);
	}
	const libraries = [keep, ...repeats];
	const components = await store.components(libraries.map(({ _id }) => _id));
	const plan = planComponents(merge, components);
	const uses = await store.uses(
		[...libraries, ...components].map(({ _id }) => String(_id))
	);
	report(merge, plan, uses, log);
	const wait = reasonToWait(merge, plan, uses);
	if (wait) {
		log(`${label}: ${name} left alone: ${wait}`);
		return { archived: 0, merged: 0, refused: 1 };
	}
	const { same, steps } = stepsOf(merge, plan, uses);
	const rows = steps.reduce((sum, { changes }) => sum + changes.length, 0);
	const open = steps.filter(({ done }) => !done);
	const fills = Object.keys(fill).length > 0 || lacksKeys(merge);
	if (plan.moves.length + open.length + rows === 0 && !fills) {
		log(`${label}: ${name} has nothing left to do`);
		return { archived: 0, merged: 0, refused: 0 };
	}
	log(
		`${label}: ${name}: ${plan.moves.length} components move, ${plan.doubles.filter(({ done }) => !done).length} components and ${repeats.filter((one) => !one.duplicateOf).length} libraries get archived, ${rows} writes to what points to them, ${same} stay because the same person has one there`
	);
	if (!write) {
		return { archived: 0, merged: 0, refused: 0 };
	}
	for (const row of plan.moves) {
		log(wasLine(row));
		await store.move(row, keep);
	}
	const archived = await writeSteps(store, keep, steps, log);
	if (archived > 0 || fills) {
		await fillKeep(keep, fill);
	}
	return { archived, merged: 1, refused: 0 };
}
