import { canonicalizeUrl } from "@updatenight/types/canonical-url";
import { entryOwnRepo } from "@updatenight/types/entry-dedupe";
import type { EntryMerge, EntryPlan, PlanEntry } from "./dedupe-plan.ts";

/**
 * Merges only the double entries that a person named, each with the entry
 * that stays (issue #687). The full cleanup (dedupe-cleanup.ts) chooses by
 * itself and also archives junk and double stories; here everything that is
 * not named stays as it is. Worked out without the database, like
 * dedupe-plan.ts, so the report and the write do the same.
 */

export interface NamedMerge {
	/** Slug of the entry that stays. */
	keep: string;
	/** Slugs of its repeats. */
	repeats: string[];
}

/** What the entry that stays takes over from its repeats. */
export interface KeepFill {
	description?: string;
	docsUrl?: string;
	homepageUrl?: string;
	repoUrl?: string;
	tagline?: string;
}

export interface ReadyMerge extends EntryMerge {
	fill: KeepFill;
}

export interface NamedPlan {
	ready: ReadyMerge[];
	refused: { asked: NamedMerge; reason: string }[];
}

const FILLED_WHEN_EMPTY = [
	"repoUrl",
	"docsUrl",
	"tagline",
	"description",
] as const;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** `papra=papra-64l1ux+papra-kpb4xa,treg=treg-mlsm3g`: what stays = what goes. */
export function parseNamedMerges(value: string): NamedMerge[] {
	const merges = value.split(",").map((part) => {
		const [keep = "", repeats = "", ...more] = part.trim().split("=");
		return { keep, more, repeats: repeats.split("+") };
	});
	const slugs = merges.flatMap(({ keep, repeats }) => [keep, ...repeats]);
	if (
		merges.some(({ more }) => more.length > 0) ||
		!slugs.every((slug) => SLUG_RE.test(slug))
	) {
		throw new Error(
			"--merge needs the slug that stays and its repeats, e.g. papra=papra-64l1ux+papra-kpb4xa,treg=treg-mlsm3g"
		);
	}
	if (new Set(slugs).size < slugs.length) {
		throw new Error("--merge names an entry twice");
	}
	return merges.map(({ keep, repeats }) => ({ keep, repeats }));
}

/** The shortest homepage that `keep` lies under: papra.app for papra.app/en. */
function homepageOf(keep: PlanEntry, repeats: readonly PlanEntry[]) {
	let best = canonicalizeUrl(keep.homepageUrl ?? "");
	let found: string | undefined;
	for (const { homepageUrl } of repeats) {
		const other = canonicalizeUrl(homepageUrl ?? "");
		if (homepageUrl && other && best?.startsWith(`${other}/`)) {
			best = other;
			found = homepageUrl;
		}
	}
	return found;
}

/** What `keep` does not have itself and a repeat does. */
export function fillOf(
	keep: PlanEntry,
	repeats: readonly PlanEntry[]
): KeepFill {
	const fill: KeepFill = {};
	const homepageUrl = homepageOf(keep, repeats);
	if (homepageUrl) {
		fill.homepageUrl = homepageUrl;
	}
	for (const field of FILLED_WHEN_EMPTY) {
		const value = repeats.map((entry) => entry[field]).find(Boolean);
		if (!keep[field] && value) {
			fill[field] = value;
		}
	}
	return fill;
}

const slugsOf = (group: EntryMerge) =>
	[group.keep, ...group.archive].map((entry) => entry.slug);

const sameSlugs = (a: readonly string[], b: readonly string[]) =>
	a.length === b.length && a.every((slug) => b.includes(slug));

function refusal(keep: PlanEntry, repeats: readonly PlanEntry[]) {
	if (keep.status !== "published") {
		return `${keep.slug} is not published`;
	}
	// The old address of a repeat leads on only within its own kind.
	return repeats.some((entry) => entry.kind !== keep.kind)
		? "entries of two kinds"
		: undefined;
}

const hasTwoRepos = ({ archive, keep }: EntryMerge) =>
	new Set([keep, ...archive].map(entryOwnRepo).filter(Boolean)).size > 1;

/**
 * A group is merged only when the plan finds exactly the named entries. With
 * `components` a repeat may have components of its own: the caller merges
 * those too (issue #706).
 */
export function planNamedMerges(
	plan: Pick<EntryPlan, "held" | "merges">,
	asked: readonly NamedMerge[],
	{ components = false } = {}
): NamedPlan {
	const out: NamedPlan = { ready: [], refused: [] };
	const open = components
		? [...plan.merges, ...plan.held.filter((group) => !hasTwoRepos(group))]
		: plan.merges;
	for (const named of asked) {
		const slugs = [named.keep, ...named.repeats];
		const exact = (group: EntryMerge) => sameSlugs(slugsOf(group), slugs);
		const group = open.find(exact);
		const keep =
			group &&
			[group.keep, ...group.archive].find((entry) => entry.slug === named.keep);
		if (group && keep) {
			const archive = [group.keep, ...group.archive].filter(
				(entry) => entry !== keep
			);
			const reason = refusal(keep, archive);
			if (reason) {
				out.refused.push({ asked: named, reason });
			} else {
				out.ready.push({ archive, fill: fillOf(keep, archive), keep });
			}
			continue;
		}
		if (plan.held.some(exact)) {
			out.refused.push({
				asked: named,
				reason:
					"two different repositories, or a repeat with components of its own",
			});
			continue;
		}
		const near = [...plan.merges, ...plan.held]
			.map(slugsOf)
			.filter((found) => found.some((slug) => slugs.includes(slug)))
			.map((found) => found.join(" + "));
		out.refused.push({
			asked: named,
			reason:
				near.length > 0
					? `not exactly this group, found: ${near.join("; ")}`
					: "no double entries with these slugs",
		});
	}
	return out;
}
