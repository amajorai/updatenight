import { canonicalizeUrl } from "@updatenight/types/canonical-url";
import type {
	AdvisoryEntry,
	AdvisoryPackage,
} from "@updatenight/types/security-advisories";

/**
 * Which directory entries are the affected software. Only exact matches
 * count: the entry's own GitHub repository, or the entry's own package page
 * in the package's registry. An entry stores both as "url:<kind>:<address>"
 * in its `dedupeKeys`. Names are never compared.
 */
const ENTRY_KINDS = ["tool", "skill", "mcp", "component-library"] as const;
const REPOSITORY = /^https:\/\/github\.com\/[^/?#]+\/[^/?#]+$/;

const REGISTRY_PAGES: Partial<Record<AdvisoryPackage["ecosystem"], string>> = {
	npm: "https://npmjs.com/package/",
	pip: "https://pypi.org/project/",
	rust: "https://crates.io/crates/",
};

/** The repository itself in its one spelling, or null for any other page. */
export function repositoryUrl(value: string | null): string | null {
	const url = value ? canonicalizeUrl(value) : null;
	return url && REPOSITORY.test(url) ? url : null;
}

/** The addresses that name the affected software of an advisory. */
export function advisoryMatchUrls({
	packages,
	sourceRepo,
}: {
	packages: readonly Pick<AdvisoryPackage, "ecosystem" | "name">[];
	sourceRepo: string | null;
}): string[] {
	const urls = new Set<string>();
	const repository = repositoryUrl(sourceRepo);
	if (repository) {
		urls.add(repository);
	}
	for (const { ecosystem, name } of packages) {
		const page = REGISTRY_PAGES[ecosystem];
		const url = page ? canonicalizeUrl(`${page}${name}`) : null;
		if (url) {
			urls.add(url);
		}
	}
	return [...urls];
}

/** The keys an entry with this address may hold. */
export function entryKeysOf(url: string): string[] {
	return ENTRY_KINDS.map((kind) => `url:${kind}:${url}`);
}

export interface KeyedEntry extends AdvisoryEntry {
	dedupeKeys?: string[] | null;
}

/** The entries that hold each key, for `entriesOf`. */
export function entriesByKey(
	entries: readonly KeyedEntry[]
): Map<string, AdvisoryEntry[]> {
	const byKey = new Map<string, AdvisoryEntry[]>();
	for (const { dedupeKeys, kind, name, slug } of entries) {
		for (const key of dedupeKeys ?? []) {
			byKey.set(key, [...(byKey.get(key) ?? []), { kind, name, slug }]);
		}
	}
	return byKey;
}

/** The entries behind an advisory's addresses, each once. */
export function entriesOf(
	matchUrls: readonly string[],
	byKey: ReadonlyMap<string, AdvisoryEntry[]>
): AdvisoryEntry[] {
	const found = new Map<string, AdvisoryEntry>();
	for (const key of matchUrls.flatMap(entryKeysOf)) {
		for (const entry of byKey.get(key) ?? []) {
			found.set(`${entry.kind}:${entry.slug}`, entry);
		}
	}
	return [...found.values()];
}
