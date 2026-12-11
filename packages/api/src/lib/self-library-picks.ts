import { isObjectId } from "@updatenight/db/object-id";
import { getComponentLibraryHref } from "@updatenight/types/component-library";
import { connectedDb } from "./connected-db.ts";
import { entryBrandsOf, withEntryBrandsFrom } from "./entry-brands.ts";

/**
 * The picks of the onboarding on the account (GET and PUT /api/me/picks, see
 * apps/web/docs/self-library-contract.md). The account keeps each pick as
 * its id, kind and when it was picked; the rest of a pick is read from the
 * published entry or the news outlet, the same way the web app builds an
 * onboarding tile from GET /api/entries and GET /api/brands?kind=outlets
 * (apps/web/src/lib/onboarding-candidates.ts).
 */

export const ENTRY_PICK_KINDS = [
	"tool",
	"mcp",
	"skill",
	"component-library",
] as const;
export const PICK_KINDS = [...ENTRY_PICK_KINDS, "outlet"] as const;

export type PickKind = (typeof PICK_KINDS)[number];
type EntryPickKind = (typeof ENTRY_PICK_KINDS)[number];

/** Most picks one account keeps: three steps of 48 tiles at most. */
export const MAX_PICKS = 200;

export interface PickRef {
	id: string;
	kind: PickKind;
}

/** A pick as the web app draws it: an OnboardingCandidate of the web app. */
export interface ResolvedPick {
	categories: string[];
	href: string;
	id: string;
	kind: PickKind;
	logo: string;
	name: string;
	slug: string;
	tagline?: string;
}

export interface StoredPick extends PickRef {
	pickedAt: Date;
}

/** The one key of a pick across kinds, as `candidateKey` of the web app. */
export function pickKey(pick: Pick<PickRef, "id" | "kind">): string {
	return `${pick.kind === "outlet" ? "outlet" : "entry"}:${pick.id}`;
}

/** The size the web app asks GitHub owner avatars in for a tile. */
const TILE_AVATAR_SIZE = 96;

const GITHUB_REPO_URL_RE =
	/^https:\/\/(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:[/?#]|$)/i;

/** A non-blank string, trimmed, else undefined (entryLogoSrc of the ui package). */
function present(value: unknown): string | undefined {
	const trimmed = typeof value === "string" ? value.trim() : "";
	return trimmed === "" ? undefined : trimmed;
}

interface PickEntryRow {
	_id: unknown;
	brand?: { logo?: string };
	brandId?: unknown;
	categories?: string[] | null;
	kind: EntryPickKind;
	logo?: string | null;
	name: string;
	repoUrl?: string | null;
	slug: string;
	tagline?: string | null;
}

interface PickOutletRow {
	_id: unknown;
	description?: string | null;
	logo?: string | null;
	name: string;
	outletKey?: unknown;
	slug: string;
}

/**
 * The logo of an entry: its maker's, else its own https logo, else the
 * avatar of the owner of its GitHub repository.
 */
export function entryPickLogo(entry: PickEntryRow): string | undefined {
	const ownLogo = present(entry.logo);
	const repoUrl = present(entry.repoUrl) ?? "";
	const match = GITHUB_REPO_URL_RE.exec(repoUrl);
	const owner = match?.[1] && match[2] ? present(match[1]) : undefined;
	return (
		present(entry.brand?.logo) ??
		(ownLogo?.startsWith("https://") ? ownLogo : undefined) ??
		(owner
			? `https://github.com/${encodeURIComponent(owner)}.png?size=${TILE_AVATAR_SIZE}`
			: undefined)
	);
}

/** The page of an entry (resolveEntryHref of the ui package). */
export function entryPickHref(kind: EntryPickKind, slug: string): string {
	switch (kind) {
		case "component-library":
			return getComponentLibraryHref(slug);
		case "tool":
			return `/tools/${slug}`;
		case "skill":
			return `/skills/${slug}`;
		case "mcp":
			return `/mcp/${slug}`;
		default: {
			const exhaustiveKind: never = kind;
			return exhaustiveKind;
		}
	}
}

function fromEntry(entry: PickEntryRow): ResolvedPick | null {
	const logo = entryPickLogo(entry);
	if (!logo) {
		return null;
	}
	return {
		categories: entry.categories ?? [],
		href: entryPickHref(entry.kind, entry.slug),
		id: String(entry._id),
		kind: entry.kind,
		logo,
		name: entry.name,
		slug: entry.slug,
		...(entry.tagline ? { tagline: entry.tagline } : {}),
	};
}

function fromOutlet(outlet: PickOutletRow): ResolvedPick | null {
	if (typeof outlet.outletKey !== "string" || !outlet.logo) {
		return null;
	}
	return {
		categories: [],
		href: `/publishers/${encodeURIComponent(outlet.slug)}`,
		id: String(outlet._id),
		kind: "outlet",
		logo: outlet.logo,
		name: outlet.name,
		slug: outlet.slug,
		...(outlet.description ? { tagline: outlet.description } : {}),
	};
}

const PICK_ENTRY_FIELDS =
	"kind slug name tagline categories logo repoUrl brandId";
const PICK_OUTLET_FIELDS = "name slug logo description outletKey";

/**
 * The picks that are still real, by `pickKey`: published entries of a pick
 * kind, and publishers that are news outlets, each with a logo. Anything else
 * (an unknown id, a draft, an entry of another kind) is left out.
 */
export async function resolvePicks(
	refs: readonly PickRef[]
): Promise<Map<string, ResolvedPick>> {
	const valid = refs.filter((ref) => isObjectId(ref.id));
	const entryIds = [
		...new Set(valid.filter((ref) => ref.kind !== "outlet").map((r) => r.id)),
	];
	const outletIds = [
		...new Set(valid.filter((ref) => ref.kind === "outlet").map((r) => r.id)),
	];
	const resolved = new Map<string, ResolvedPick>();
	if (entryIds.length === 0 && outletIds.length === 0) {
		return resolved;
	}
	const { Brand, Entry } = await connectedDb();
	const [entries, outlets] = await Promise.all([
		entryIds.length === 0
			? []
			: (Entry.find({
					_id: { $in: entryIds },
					kind: { $in: ENTRY_PICK_KINDS },
					status: "published",
				})
					.select(PICK_ENTRY_FIELDS)
					.lean() as unknown as Promise<PickEntryRow[]>),
		outletIds.length === 0
			? []
			: (Brand.find({ _id: { $in: outletIds } })
					.select(PICK_OUTLET_FIELDS)
					.lean() as unknown as Promise<PickOutletRow[]>),
	]);
	const withMakers = withEntryBrandsFrom(
		entries,
		await entryBrandsOf(entries)
	) as PickEntryRow[];
	for (const pick of [
		...withMakers.map(fromEntry),
		...outlets.map(fromOutlet),
	]) {
		if (pick) {
			resolved.set(pickKey(pick), pick);
		}
	}
	return resolved;
}

/**
 * The new set of picks: the asked ones that are real, in the order asked,
 * each once. A pick the account had keeps its `pickedAt`; a new one is
 * picked `now`. The kind is the entry's own.
 */
export function mergePicks(
	asked: readonly PickRef[],
	resolved: ReadonlyMap<string, ResolvedPick>,
	stored: readonly StoredPick[],
	now: Date
): StoredPick[] {
	const pickedAtOf = new Map(
		stored.map((pick) => [pickKey(pick), new Date(pick.pickedAt)])
	);
	const seen = new Set<string>();
	const out: StoredPick[] = [];
	for (const ref of asked) {
		const key = pickKey(ref);
		const pick = resolved.get(key);
		if (!pick || seen.has(key)) {
			continue;
		}
		seen.add(key);
		out.push({
			id: pick.id,
			kind: pick.kind,
			pickedAt: pickedAtOf.get(key) ?? now,
		});
	}
	return out;
}

/** The answer of GET and PUT /api/me/picks. */
export interface PicksAnswer {
	completedAt: string | null;
	picks: (ResolvedPick & { pickedAt: string })[];
}

/** The stored picks as full picks, leaving out any that are gone since. */
export function picksAnswer(
	stored: readonly StoredPick[],
	resolved: ReadonlyMap<string, ResolvedPick>,
	completedAt: Date | null | undefined
): PicksAnswer {
	const picks: PicksAnswer["picks"] = [];
	for (const item of stored) {
		const pick = resolved.get(pickKey(item));
		if (pick) {
			picks.push({ ...pick, pickedAt: new Date(item.pickedAt).toISOString() });
		}
	}
	return {
		completedAt: completedAt ? new Date(completedAt).toISOString() : null,
		picks,
	};
}
