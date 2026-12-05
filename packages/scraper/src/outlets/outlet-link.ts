/**
 * Gives every news story the publisher profile of its outlet. An outlet is
 * a publisher (a Brand): the one that already has that website, or a new
 * one made from the story's address, so a tool maker that also publishes
 * news has one profile for both.
 */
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
	createPublisherBook,
	type LinkedPublisher,
	linkedPublisher,
	type PublisherBook,
} from "./publisher-book.ts";
import type { SweepOptions } from "./sweep-parts.ts";

export interface OutletLinkDeps {
	/**
	 * The publishers it finds and makes, shared with the maker linker of the
	 * same process. The book decides whether this is a dry run.
	 */
	book: PublisherBook;
	log: (line: string) => void;
	/** Unset in tests and offline: outlets are then made without lookups. */
	net?: OutletNet;
}

export type LinkedOutlet = LinkedPublisher;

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

export function createOutletLinker(deps: OutletLinkDeps): OutletLinker {
	const { book } = deps;
	const { dryRun } = book;

	const make = async (ref: OutletRef, name: string): Promise<LinkedOutlet> => {
		const publishers = await book.index();
		const found = publishers.find(ref);
		if (found) {
			if (!found.publisher.outletKey) {
				await book.claim(found.publisher, found.key);
			}
			return linkedPublisher(found.publisher, false);
		}
		const title = name || fallbackOutletName(ref);
		const named = publishers.findByName(ref, title);
		if (named) {
			if (named.outletKey) {
				publishers.remember(named, ref.key);
			} else {
				await book.claim(named, ref.key);
			}
			return linkedPublisher(named, false);
		}
		// A dry run asks nobody: it only counts.
		const profile = dryRun ? {} : await outletProfile(ref, deps.net);
		const label = profile.name || title;
		const { created, publisher } = await book.create(
			outletSlugCandidates(ref, label),
			{
				createdFrom: "news",
				outletKey: ref.key,
				...(ref.website ? { website: ref.website } : {}),
				...(profile.logo ? { logo: profile.logo } : {}),
				...(profile.description ? { description: profile.description } : {}),
			},
			label,
			// Another process made this outlet first.
			() => book.findOne({ outletKey: ref.key })
		);
		if (created) {
			deps.log(
				`outlet${dryRun ? " (dry run)" : ""}: ${publisher.name} (${ref.key}) at /publishers/${publisher.slug}`
			);
		}
		return linkedPublisher(publisher, created);
	};

	// Two stories of one new outlet at once make it once. Two sites of one
	// name ("businessinsider.com" and ".in") are made one after the other, so
	// the second finds the first by its name.
	const outletFor = (ref: OutletRef, name: string): Promise<LinkedOutlet> =>
		book.once(
			ref.key,
			() => make(ref, name),
			ref.platform === "site" ? nameKey(name) : ""
		);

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
	options: Pick<SweepOptions, "dryRun"> = {}
): Promise<OutletLinker> {
	const { Brand } = await import("@updatenight/db");
	const { loadOutletNet } = await import("./outlet-profile.ts");
	return createOutletLinker({
		book: createPublisherBook(Brand, options),
		log,
		net: await loadOutletNet(),
	});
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
