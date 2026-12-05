/**
 * Every publisher by the outlet keys it answers to, so a run looks up an
 * outlet in memory instead of asking the database once per story.
 */
import {
	type OutletRef,
	outletMatchKeys,
	publisherOutletKeys,
} from "./outlet-key.ts";
import { nameFitsHost, nameKey } from "./outlet-name.ts";

export interface Publisher {
	/** Unset only on an outlet a dry run would create. */
	_id?: unknown;
	createdAt?: Date | string;
	/** "news" on a publisher the outlet linker made. */
	createdFrom?: string;
	logo?: string;
	name: string;
	orgId?: string;
	outletKey?: string;
	slug: string;
	verified?: boolean;
	website?: string;
}

/** The fields of a Brand the index needs. */
export const PUBLISHER_FIELDS =
	"name slug website logo outletKey createdFrom verified orgId createdAt";

export class PublisherIndex {
	private readonly byId = new Map<string, Publisher>();
	private readonly byName = new Map<string, Publisher[]>();
	private readonly byOutletKey = new Map<string, Publisher>();
	private readonly byOwnKey = new Map<string, Publisher[]>();
	private readonly bySlug = new Map<string, Publisher>();

	constructor(publishers: readonly Publisher[]) {
		for (const publisher of publishers) {
			this.add(publisher);
		}
	}

	add(publisher: Publisher): void {
		this.bySlug.set(publisher.slug, publisher);
		if (publisher._id) {
			this.byId.set(String(publisher._id), publisher);
		}
		if (publisher.outletKey) {
			this.byOutletKey.set(publisher.outletKey, publisher);
		}
		for (const key of publisherOutletKeys(publisher)) {
			push(this.byOwnKey, key, publisher);
		}
		push(this.byName, nameKey(publisher.name), publisher);
	}

	/** Makes a publisher the outlet of a key it answered to. */
	claim(publisher: Publisher, key: string): void {
		publisher.outletKey = key;
		this.byOutletKey.set(key, publisher);
	}

	/**
	 * Files a key under a publisher for the rest of this run only, when the
	 * publisher is the outlet of another key already.
	 */
	remember(publisher: Publisher, key: string): void {
		this.byOutletKey.set(key, publisher);
	}

	/**
	 * The publisher a site is by name: one called exactly what the site's
	 * stories call it, when that name is plainly the site's host ("Mistral
	 * AI" at mistral.ai, a publisher whose website is docs.mistral.ai). Never
	 * for an account on a platform, and never a publisher that is such an
	 * account's outlet: the name of a post's author proves nothing.
	 */
	findByName(ref: OutletRef, name: string): Publisher | null {
		if (ref.platform !== "site" || !nameFitsHost(name, ref.host)) {
			return null;
		}
		const candidates = (this.byName.get(nameKey(name)) ?? []).filter(
			(publisher) => !publisher.outletKey?.includes("/")
		);
		return best(candidates, ref.host);
	}

	hasSlug(slug: string): boolean {
		return this.bySlug.has(slug);
	}

	/** The publisher with this slug, or null. */
	withSlug(slug: string): Publisher | null {
		return this.bySlug.get(slug) ?? null;
	}

	/** The publisher with this id, or null. */
	get(id: string): Publisher | null {
		return this.byId.get(id) ?? null;
	}

	/** The publisher of an outlet, and the key it was found under. */
	find(ref: OutletRef): { key: string; publisher: Publisher } | null {
		for (const key of outletMatchKeys(ref)) {
			const publisher =
				this.byOutletKey.get(key) ?? best(this.byOwnKey.get(key) ?? [], key);
			if (publisher) {
				return { key, publisher };
			}
		}
		return null;
	}
}

function push(
	map: Map<string, Publisher[]>,
	key: string,
	publisher: Publisher
) {
	if (!key) {
		return;
	}
	const list = map.get(key) ?? [];
	list.push(publisher);
	map.set(key, list);
}

/**
 * Of several publishers with one website or name, the one that is most surely the
 * owner: verified, then claimed, then named like the address, then oldest.
 */
function best(candidates: readonly Publisher[], key: string): Publisher | null {
	const labels = (key.split("/").pop() ?? key).split(".");
	const rank = (publisher: Publisher) =>
		[
			publisher.verified ? 0 : 1,
			publisher.orgId ? 0 : 1,
			labels.includes(publisher.slug) ? 0 : 1,
			new Date(publisher.createdAt ?? 0).getTime(),
		] as const;
	let winner: Publisher | null = null;
	for (const candidate of candidates) {
		if (!winner || isBefore(rank(candidate), rank(winner))) {
			winner = candidate;
		}
	}
	return winner;
}

function isBefore(a: readonly number[], b: readonly number[]): boolean {
	for (const [i, value] of a.entries()) {
		const other = b[i] ?? 0;
		if (value !== other) {
			return value < other;
		}
	}
	return false;
}
