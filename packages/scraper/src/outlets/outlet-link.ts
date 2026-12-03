/**
 * Gives every news story the publisher profile of its outlet. An outlet is
 * a publisher (a Brand): the one that already has that website, or a new
 * one made from the story's address, so a tool maker that also publishes
 * news has one profile for both.
 */
import { isDuplicateKeyError } from "@updatenight/db/duplicate-key";
import { errorMessage } from "../error-text.ts";
import type { OutletRef } from "./outlet-key.ts";
import {
	fallbackOutletName,
	nameKey,
	outletName,
	outletSlugCandidates,
} from "./outlet-name.ts";
import {
	lookUpOutlet,
	type OutletNet,
	outletProfile,
} from "./outlet-profile.ts";
import {
	PUBLISHER_FIELDS,
	type Publisher,
	PublisherIndex,
} from "./publisher-index.ts";

// biome-ignore lint/suspicious/noExplicitAny: mongoose models are loaded lazily
type Model = any;

export interface OutletLinkDeps {
	Brand: Model;
	log: (line: string) => void;
	/** Unset in tests and offline: outlets are then made without lookups. */
	net?: OutletNet;
}

export interface LinkedOutlet {
	/** Unset only in a dry run, for an outlet that would be created. */
	brandId?: string;
	/** A profile was made for this outlet; false when a publisher had it. */
	created: boolean;
	slug: string;
}

export interface OutletLinker {
	/**
	 * The profile of the outlet a story comes from. Never throws: a story
	 * whose outlet cannot be found or made is written without one.
	 */
	brandIdFor: (
		sourceUrl: string,
		sourceName: string
	) => Promise<string | undefined>;
	/** The profile of an outlet, made when no publisher has it yet. */
	outletFor: (ref: OutletRef, name: string) => Promise<LinkedOutlet>;
	/** The outlet of a story's address, or null when it names none. */
	refFor: (
		sourceUrl: string
	) => Promise<{ name?: string; ref: OutletRef | null }>;
}

const MAX_SLUG_TRIES = 50;

function linked(publisher: Publisher, created: boolean): LinkedOutlet {
	return {
		...(publisher._id ? { brandId: String(publisher._id) } : {}),
		created,
		slug: publisher.slug,
	};
}

export function createOutletLinker(
	deps: OutletLinkDeps,
	options: { dryRun?: boolean } = {}
): OutletLinker {
	const { Brand } = deps;
	let loading: Promise<PublisherIndex> | undefined;
	const making = new Map<string, Promise<LinkedOutlet>>();
	/** The last make of a site by each name: one name, one make at a time. */
	const naming = new Map<string, Promise<unknown>>();

	const index = (): Promise<PublisherIndex> => {
		loading ??= Brand.find({})
			.select(PUBLISHER_FIELDS)
			.lean()
			.then((rows: Publisher[]) => new PublisherIndex(rows));
		return loading as Promise<PublisherIndex>;
	};

	/** Stores a new outlet under the first slug that is free. */
	const store = async (
		publishers: PublisherIndex,
		ref: OutletRef,
		fields: Record<string, unknown>,
		name: string
	): Promise<{ created: boolean; publisher: Publisher }> => {
		const bases = outletSlugCandidates(ref, name);
		const numbered = (n: number) => `${bases[0] ?? "outlet"}-${n}`;
		for (let attempt = 0; attempt < MAX_SLUG_TRIES; attempt++) {
			const slug = bases[attempt] ?? numbered(attempt - bases.length + 2);
			if (publishers.hasSlug(slug)) {
				continue;
			}
			if (options.dryRun) {
				return { created: true, publisher: { ...fields, name, slug } };
			}
			try {
				const made = await Brand.create({ ...fields, name, slug });
				const publisher = { ...fields, _id: made._id, name, slug };
				return { created: true, publisher };
			} catch (error) {
				if (!isDuplicateKeyError(error)) {
					throw error;
				}
				// Another process made this outlet first, or took the slug.
				const theirs = await Brand.findOne({ outletKey: ref.key })
					.select(PUBLISHER_FIELDS)
					.lean();
				if (theirs) {
					return { created: false, publisher: theirs as Publisher };
				}
			}
		}
		throw new Error(`No free slug for the outlet ${ref.key}`);
	};

	/** Makes a publisher found by its website the outlet of that address. */
	const claim = async (
		publishers: PublisherIndex,
		publisher: Publisher,
		key: string
	) => {
		publishers.claim(publisher, key);
		if (options.dryRun) {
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

	const make = async (ref: OutletRef, name: string): Promise<LinkedOutlet> => {
		const publishers = await index();
		const found = publishers.find(ref);
		if (found) {
			if (!found.publisher.outletKey) {
				await claim(publishers, found.publisher, found.key);
			}
			return linked(found.publisher, false);
		}
		const title = name || fallbackOutletName(ref);
		const named = publishers.findByName(ref, title);
		if (named) {
			if (named.outletKey) {
				publishers.remember(named, ref.key);
			} else {
				await claim(publishers, named, ref.key);
			}
			return linked(named, false);
		}
		// A dry run asks nobody: it only counts.
		const profile = options.dryRun ? {} : await outletProfile(ref, deps.net);
		const { created, publisher } = await store(
			publishers,
			ref,
			{
				createdFrom: "news",
				outletKey: ref.key,
				...(ref.website ? { website: ref.website } : {}),
				...(profile.logo ? { logo: profile.logo } : {}),
				...(profile.description ? { description: profile.description } : {}),
			},
			profile.name || title
		);
		// A dry run keeps what it would make, so the rest of the run counts
		// the stories of that outlet as matched, like the real run does.
		publishers.add(publisher);
		if (created) {
			deps.log(
				`outlet${options.dryRun ? " (dry run)" : ""}: ${publisher.name} (${ref.key}) at /publishers/${publisher.slug}`
			);
		}
		return linked(publisher, created);
	};

	const outletFor = (ref: OutletRef, name: string): Promise<LinkedOutlet> => {
		// Two stories of one new outlet at once make it once.
		const running = making.get(ref.key);
		if (running) {
			return running.then((outlet) => ({ ...outlet, created: false }));
		}
		// Two sites of one name ("businessinsider.com" and ".in") are made one
		// after the other, so the second finds the first by its name.
		const lock = ref.platform === "site" ? nameKey(name) : "";
		const before = (lock && naming.get(lock)) || Promise.resolve();
		const made = before
			.then(() => make(ref, name))
			.finally(() => making.delete(ref.key));
		making.set(ref.key, made);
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

	const refFor = (sourceUrl: string) => lookUpOutlet(sourceUrl, deps.net);

	return {
		outletFor,
		refFor,
		brandIdFor: async (sourceUrl, sourceName) => {
			try {
				const { name, ref } = await refFor(sourceUrl);
				if (!ref) {
					return;
				}
				const outlet = await outletFor(
					ref,
					name ?? outletName(ref, sourceName)
				);
				return outlet.brandId;
			} catch (error) {
				deps.log(`outlet: none for ${sourceUrl}: ${errorMessage(error)}`);
				return;
			}
		},
	};
}

/** The linker of the real database and network. */
export async function loadOutletLinker(
	log: (line: string) => void,
	options: { dryRun?: boolean } = {}
): Promise<OutletLinker> {
	const { Brand } = await import("@updatenight/db");
	const { loadOutletNet } = await import("./outlet-profile.ts");
	return createOutletLinker(
		{ Brand, log, net: await loadOutletNet() },
		options
	);
}

/**
 * The outlet of one story, for the admin form: finds or makes its profile
 * and answers its id, or undefined when the address names no outlet or
 * anything failed. Never throws: the story is saved either way, and the
 * next sweep tries again. Needs a connected database.
 */
export async function linkStoryOutlet(
	sourceUrl: string,
	sourceName: string,
	log: (line: string) => void = console.log
): Promise<string | undefined> {
	try {
		const linker = await loadOutletLinker(log);
		return await linker.brandIdFor(sourceUrl, sourceName);
	} catch (error) {
		log(`outlet: none for ${sourceUrl}: ${errorMessage(error)}`);
		return;
	}
}
