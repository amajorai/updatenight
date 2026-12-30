import { entryOwnRepo } from "@updatenight/types/entry-dedupe";
import { canonicalizeUrl } from "./canonical-url.ts";

export interface IndexedEntry {
	id: string;
	/** The repo that names this entry, canonical; null when none does. */
	repo: string | null;
	/** A bare draft from the old bulk path, safe to overwrite in place. */
	upgradable: boolean;
}

interface EntryLike {
	_id: unknown;
	aiProcessed?: boolean;
	homepageUrl?: string;
	repoUrl?: string;
	source?: { kind?: string };
	status?: string;
}

const BARE_DRAFT_SOURCES = new Set(["discord", "telegram"]);

export function isBareDraft(entry: EntryLike): boolean {
	return (
		entry.aiProcessed !== true &&
		entry.status === "draft" &&
		BARE_DRAFT_SOURCES.has(entry.source?.kind ?? "")
	);
}

/**
 * Existing entries by canonical homepage and repo URL, so the extract stage
 * can link a shared link to an entry instead of creating a second one.
 * URLs reserved by work in flight are tracked too, so two items for the
 * same product in one run do not both create an entry.
 */
export class EntryIndex {
	private readonly byUrl = new Map<string, IndexedEntry[]>();
	private readonly reserved = new Set<string>();

	static fromEntries(entries: readonly EntryLike[]): EntryIndex {
		const index = new EntryIndex();
		for (const entry of entries) {
			index.add(entry);
		}
		return index;
	}

	add(entry: EntryLike): void {
		const indexed: IndexedEntry = {
			id: String(entry._id),
			repo: entryOwnRepo(entry),
			upgradable: isBareDraft(entry),
		};
		for (const url of [entry.homepageUrl, entry.repoUrl]) {
			const key = url ? canonicalizeUrl(url) : null;
			if (!key) {
				continue;
			}
			// Several entries can name one website. An entry added again, such as
			// an upgraded draft, replaces what was known of it.
			const others = (this.byUrl.get(key) ?? []).filter(
				(other) => other.id !== indexed.id
			);
			this.byUrl.set(key, [...others, indexed]);
		}
	}

	/**
	 * The first entry matching any of the URLs, real entries first. With the
	 * `repo` of the item, an entry of another repo is no match: a company can
	 * have many repos that all name its one website.
	 */
	find(
		urls: ReadonlyArray<string | undefined>,
		repo?: string
	): IndexedEntry | null {
		const ownRepo = repo ? canonicalizeUrl(repo) : null;
		let upgradable: IndexedEntry | null = null;
		for (const url of urls) {
			const key = url ? canonicalizeUrl(url) : null;
			const hits = (key ? (this.byUrl.get(key) ?? []) : []).filter(
				(hit) => !(ownRepo && hit.repo) || hit.repo === ownRepo
			);
			const real = hits.find((hit) => !hit.upgradable);
			if (real) {
				return real;
			}
			upgradable ??= hits[0] ?? null;
		}
		return upgradable;
	}

	/** Reserves URLs for one item; false when another item holds one. */
	reserve(urls: ReadonlyArray<string | undefined>): boolean {
		const keys = urls
			.map((url) => (url ? canonicalizeUrl(url) : null))
			.filter((key): key is string => Boolean(key));
		if (keys.some((key) => this.reserved.has(key))) {
			return false;
		}
		for (const key of keys) {
			this.reserved.add(key);
		}
		return true;
	}

	release(urls: ReadonlyArray<string | undefined>): void {
		for (const url of urls) {
			const key = url ? canonicalizeUrl(url) : null;
			if (key) {
				this.reserved.delete(key);
			}
		}
	}
}
