import { resolveEntryHref } from "@updatenight/ui/components/entry-card";
import { entryLogoSrc } from "@updatenight/ui/lib/entry-logo";
import { entryGithub, entryOwnLogo } from "@/src/lib/catalog-entry";
import { entriesQuery } from "@/src/lib/directory-entries";
import { publisherHref } from "@/src/lib/publisher-counts";
import {
	ONBOARDING_STEPS,
	type OnboardingCandidate,
	type OnboardingStepId,
	type PickKind,
	SELF_LIBRARY_API,
	STEP_COPY,
} from "@/src/lib/self-library";
import { serverFetch } from "@/src/lib/server-api";

/** Tiles a step shows at once; the rest wait to fill a removed tile. */
export const STEP_TILES = 18;

/** Candidates asked for per step: the grid and enough to refill it. */
export const STEP_POOL = 48;

/** How many entries of each kind the fallback reads, most starred first. */
const KIND_SAMPLE = 60;

type EntryKind = Exclude<PickKind, "outlet">;

/** An item of GET /api/entries, as far as a tile needs it. */
interface ListedEntry {
	_id: string;
	brand?: { logo?: string; name?: string } | null;
	categories?: string[];
	kind: EntryKind;
	logo?: string;
	name: string;
	repoUrl?: string;
	slug: string;
	tagline?: string;
}

/** An item of GET /api/brands?kind=outlets. */
interface ListedOutlet {
	_id: string;
	description?: string;
	logo?: string;
	name: string;
	newsCount?: number;
	slug: string;
}

/**
 * The real logo of an entry: its maker's, else its own, else the owner of its
 * GitHub repository.
 */
function entryLogo(entry: ListedEntry): string | undefined {
	return entryLogoSrc(
		{
			brandLogo: entry.brand?.logo,
			entryLogo: entryOwnLogo(entry),
			githubOwner: entryGithub(entry)?.repo.owner,
		},
		96
	);
}

function fromEntry(entry: ListedEntry): OnboardingCandidate | null {
	const logo = entryLogo(entry);
	if (!logo) {
		return null;
	}
	return {
		categories: entry.categories ?? [],
		href: resolveEntryHref({ kind: entry.kind, slug: entry.slug }),
		id: String(entry._id),
		kind: entry.kind,
		logo,
		name: entry.name,
		slug: entry.slug,
		tagline: entry.tagline,
	};
}

function fromOutlet(outlet: ListedOutlet): OnboardingCandidate | null {
	if (!outlet.logo) {
		return null;
	}
	return {
		categories: [],
		href: publisherHref(outlet.slug),
		id: String(outlet._id),
		kind: "outlet",
		logo: outlet.logo,
		name: outlet.name,
		slug: outlet.slug,
		tagline: outlet.description,
	};
}

async function entriesOfKind(kind: EntryKind): Promise<OnboardingCandidate[]> {
	try {
		const list = await serverFetch<{ items: ListedEntry[] }>(
			entriesQuery({
				kind,
				limit: KIND_SAMPLE,
				sort: "stars",
				withTotal: false,
			})
		);
		// A maker's own logo first: a GitHub owner picture is often a person's
		// face, which says less about the tool than its mark does.
		const ranked = [
			...list.items.filter((entry) => entry.brand?.logo),
			...list.items.filter((entry) => !entry.brand?.logo),
		];
		return ranked
			.map(fromEntry)
			.filter((item): item is OnboardingCandidate => item !== null);
	} catch {
		return [];
	}
}

async function outlets(): Promise<OnboardingCandidate[]> {
	try {
		const list = await serverFetch<ListedOutlet[]>("/api/brands?kind=outlets");
		return [...list]
			.sort((a, b) => (b.newsCount ?? 0) - (a.newsCount ?? 0))
			.map(fromOutlet)
			.filter((item): item is OnboardingCandidate => item !== null);
	} catch {
		return [];
	}
}

/** a0, b0, a1, b1, ...: the kinds of a step take turns in its grid. */
function takeTurns<T>(lists: T[][]): T[] {
	const out: T[] = [];
	const longest = Math.max(0, ...lists.map((list) => list.length));
	for (let index = 0; index < longest; index++) {
		for (const list of lists) {
			const item = list[index];
			if (item !== undefined) {
				out.push(item);
			}
		}
	}
	return out;
}

/** One tile per logo: three tools of one maker would read as one picture three times. */
function onePerLogo(items: OnboardingCandidate[]): OnboardingCandidate[] {
	const seen = new Set<string>();
	return items.filter((item) => {
		if (seen.has(item.logo)) {
			return false;
		}
		seen.add(item.logo);
		return true;
	});
}

/**
 * The candidates of a step from the lists the API has today: the most starred
 * entries of its kinds with a real logo, or the news outlets with the most
 * stories. Used while GET /api/onboarding/candidates is not there.
 */
async function composeStep(
	step: OnboardingStepId
): Promise<OnboardingCandidate[]> {
	const kinds = STEP_COPY[step].kinds;
	const lists = await Promise.all(
		kinds.map((kind) => (kind === "outlet" ? outlets() : entriesOfKind(kind)))
	);
	return onePerLogo(takeTurns(lists)).slice(0, STEP_POOL);
}

async function loadStep(
	step: OnboardingStepId
): Promise<OnboardingCandidate[]> {
	try {
		const answer = await serverFetch<{ items: OnboardingCandidate[] }>(
			`${SELF_LIBRARY_API.candidates}?step=${step}&limit=${STEP_POOL}`
		);
		if (Array.isArray(answer.items) && answer.items.length > 0) {
			return answer.items.filter((item) => Boolean(item.logo));
		}
	} catch {
		// Not on the API yet: build them from the catalog lists.
	}
	return composeStep(step);
}

/** Every step with its candidates. A step without any is left out. */
export async function loadOnboardingPools(): Promise<
	{ items: OnboardingCandidate[]; step: OnboardingStepId }[]
> {
	const pools = await Promise.all(
		ONBOARDING_STEPS.map(async (step) => ({
			items: await loadStep(step),
			step,
		}))
	);
	return pools.filter((pool) => pool.items.length > 0);
}
