import { canonicalizeUrl } from "./canonical-url.ts";

export interface IndexedEntry {
	id: string;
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
	private readonly byUrl = new Map<string, IndexedEntry>();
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
			upgradable: isBareDraft(entry),
		};
		for (const url of [entry.homepageUrl, entry.repoUrl]) {
			const key = url ? canonicalizeUrl(url) : null;
			if (!key) {
				continue;
			}
			const existing = this.byUrl.get(key);
			// A real entry wins over a bare draft for the same URL.
			if (!existing || (existing.upgradable && !indexed.upgradable)) {
				this.byUrl.set(key, indexed);
			}
		}
	}

	/** The first entry matching any of the URLs, real entries first. */
	find(urls: ReadonlyArray<string | undefined>): IndexedEntry | null {
		let upgradable: IndexedEntry | null = null;
		for (const url of urls) {
			const key = url ? canonicalizeUrl(url) : null;
			const hit = key ? this.byUrl.get(key) : undefined;
			if (hit && !hit.upgradable) {
				return hit;
			}
			upgradable ??= hit ?? null;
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
