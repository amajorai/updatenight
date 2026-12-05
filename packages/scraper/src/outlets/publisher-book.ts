/**
 * The publishers of one run, shared by the outlet linker and the maker
 * linker: every brand in memory, loaded once, and the writes that make or
 * mark a publisher. Both linkers of a process use one book, so a maker made
 * for a tool is the publisher a story from the same address finds, and the
 * other way around, and one address is never made twice at once.
 */
import { isDuplicateKeyError } from "@updatenight/db/duplicate-key";
import type { Model } from "../bulk/deps.ts";
import {
	PUBLISHER_FIELDS,
	type Publisher,
	PublisherIndex,
} from "./publisher-index.ts";
import { KEEP_UPDATED_AT, type SweepOptions } from "./sweep-parts.ts";

export interface LinkedPublisher {
	/** Unset only in a dry run, for a publisher that would be created. */
	brandId?: string;
	/** A profile was made; false when a publisher had it already. */
	created: boolean;
	slug: string;
}

export interface PublisherBook {
	/** Makes a publisher the outlet of a key it answered to. */
	claim: (publisher: Publisher, key: string) => Promise<void>;
	/**
	 * Stores a new publisher under the first slug that is free. When the
	 * slug was taken by another process in the meantime, `theirs` may answer
	 * the publisher that process made for the same address.
	 */
	create: (
		slugs: readonly string[],
		fields: Record<string, unknown>,
		name: string,
		theirs?: (slug: string) => Promise<Publisher | null>
	) => Promise<{ created: boolean; publisher: Publisher }>;
	readonly dryRun: boolean;
	/** One brand by a filter, with the fields of the index; null when none. */
	findOne: (filter: Record<string, unknown>) => Promise<Publisher | null>;
	index: () => Promise<PublisherIndex>;
	/**
	 * Makes the publisher of `key` once: a second call while the first runs
	 * waits for it and answers it as found, not created. Calls with the same
	 * `lock` (the name of a site) run one after the other, so the second
	 * finds what the first made.
	 */
	once: (
		key: string,
		make: () => Promise<LinkedPublisher>,
		lock?: string
	) => Promise<LinkedPublisher>;
	/**
	 * A publisher the news linker made that now has a published tool is a
	 * tool maker: it loses the news mark. A claimed or verified publisher is
	 * never written, its owner keeps it as it is. The write keeps the
	 * brand's `updatedAt`: losing the mark changes nothing on its page. A
	 * dry run, of the book or of this call, writes nothing. Answers whether
	 * the mark was (or in a dry run would be) taken off; rejects when the
	 * write fails, and the publisher keeps its mark.
	 */
	unmarkNews: (
		publisher: Publisher,
		call?: Pick<SweepOptions, "dryRun">
	) => Promise<boolean>;
}

const MAX_SLUG_TRIES = 50;

export function linkedPublisher(
	publisher: Publisher,
	created: boolean
): LinkedPublisher {
	return {
		...(publisher._id ? { brandId: String(publisher._id) } : {}),
		created,
		slug: publisher.slug,
	};
}

export function createPublisherBook(
	Brand: Model,
	options: Pick<SweepOptions, "dryRun"> = {}
): PublisherBook {
	const dryRun = options.dryRun === true;
	let loading: Promise<PublisherIndex> | undefined;
	const making = new Map<string, Promise<LinkedPublisher>>();
	/** The last make under each lock: one name, one make at a time. */
	const naming = new Map<string, Promise<unknown>>();

	const index = (): Promise<PublisherIndex> => {
		loading ??= Brand.find({})
			.select(PUBLISHER_FIELDS)
			.lean()
			.then((rows: Publisher[]) => new PublisherIndex(rows));
		return loading as Promise<PublisherIndex>;
	};

	const findOne = async (
		filter: Record<string, unknown>
	): Promise<Publisher | null> =>
		((await Brand.findOne(filter).select(PUBLISHER_FIELDS).lean()) ??
			null) as Publisher | null;

	const create: PublisherBook["create"] = async (
		slugs,
		fields,
		name,
		theirs
	) => {
		const publishers = await index();
		const numbered = (n: number) => `${slugs[0] ?? "publisher"}-${n}`;
		for (let attempt = 0; attempt < MAX_SLUG_TRIES; attempt++) {
			const slug = slugs[attempt] ?? numbered(attempt - slugs.length + 2);
			if (publishers.hasSlug(slug)) {
				continue;
			}
			if (dryRun) {
				// A dry run keeps what it would make, so the rest of the run
				// finds it like the real run does.
				const publisher: Publisher = { ...fields, name, slug };
				publishers.add(publisher);
				return { created: true, publisher };
			}
			try {
				const made = await Brand.create({ ...fields, name, slug });
				const publisher: Publisher = { ...fields, _id: made._id, name, slug };
				publishers.add(publisher);
				return { created: true, publisher };
			} catch (error) {
				if (!isDuplicateKeyError(error)) {
					throw error;
				}
				// Another process made this publisher first, or took the slug.
				const found = await theirs?.(slug);
				if (found) {
					publishers.add(found);
					return { created: false, publisher: found };
				}
			}
		}
		throw new Error(`No free slug for the publisher ${name}`);
	};

	const claim = async (publisher: Publisher, key: string) => {
		(await index()).claim(publisher, key);
		if (dryRun) {
			return;
		}
		await Brand.updateOne(
			{ _id: publisher._id, outletKey: { $exists: false } },
			{ $set: { outletKey: key } }
		).catch((error: unknown) => {
			// Another publisher holds the key already; this one still matches
			// by its website.
			if (!isDuplicateKeyError(error)) {
				throw error;
			}
		});
	};

	const unmarkNews: PublisherBook["unmarkNews"] = async (
		publisher,
		call = {}
	) => {
		const claimed = publisher.verified === true || !!publisher.orgId;
		if (publisher.createdFrom !== "news" || claimed) {
			return false;
		}
		if (call.dryRun && !dryRun) {
			// A dry caller on a live book counts the publisher and leaves the
			// book as it is for whatever else shares it.
			return true;
		}
		if (!(dryRun || publisher._id === undefined)) {
			await Brand.updateOne(
				{ _id: publisher._id },
				{ $unset: { createdFrom: "" } },
				KEEP_UPDATED_AT
			);
		}
		// Only after the write: a publisher whose write failed keeps its mark,
		// so a later call tries again.
		Reflect.deleteProperty(publisher, "createdFrom");
		return true;
	};

	const once: PublisherBook["once"] = (key, make, lock = "") => {
		const running = making.get(key);
		if (running) {
			return running.then((made) => ({ ...made, created: false }));
		}
		const before = (lock && naming.get(lock)) || Promise.resolve();
		const made = before.then(make).finally(() => making.delete(key));
		making.set(key, made);
		if (lock) {
			const settled = made.catch(() => undefined);
			naming.set(lock, settled);
			settled.then(() => {
				if (naming.get(lock) === settled) {
					naming.delete(lock);
				}
			});
		}
		return made;
	};

	return { claim, create, dryRun, findOne, index, once, unmarkNews };
}
