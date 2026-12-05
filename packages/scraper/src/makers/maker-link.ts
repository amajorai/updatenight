/**
 * Gives a tool the publisher profile of its maker: the publisher that
 * already answers to its GitHub owner or site, else a new one. It shares
 * the publishers of the outlet linker (publisher-book.ts), so a tool maker
 * that publishes news has one profile for both.
 */
import type { Model } from "../bulk/deps.ts";
import { errorMessage } from "../error-text.ts";
import {
	avatarKey,
	type OutletRef,
	publisherOutletKeys,
} from "../outlets/outlet-key.ts";
import {
	createOutletLinker,
	type OutletLinker,
} from "../outlets/outlet-link.ts";
import {
	fallbackOutletName,
	nameKey,
	outletSlug,
	outletSlugCandidates,
} from "../outlets/outlet-name.ts";
import { outletProfile } from "../outlets/outlet-profile.ts";
import {
	createPublisherBook,
	type LinkedPublisher,
	linkedPublisher,
	type PublisherBook,
} from "../outlets/publisher-book.ts";
import type { Publisher, PublisherIndex } from "../outlets/publisher-index.ts";
import type { SweepCounts, SweepOptions } from "../outlets/sweep-parts.ts";
import { CODE_PLATFORMS } from "./maker-hosts.ts";
import { type MakerAddresses, makerNameOf, makerOf } from "./maker-key.ts";
import { loadMakerVotes, MakerVotes } from "./maker-votes.ts";

export interface MakerLinkDeps {
	book: PublisherBook;
	/** Read once for the publishers tools already name; unset in some tests. */
	Entry?: Model;
	log: (line: string) => void;
}

export interface MakerTool extends MakerAddresses {
	name?: string;
	/** Only a published tool makes a new maker; any other joins one that exists. */
	status?: string;
}

export interface MakerLinker {
	/**
	 * The publisher id of a tool's maker. A tool that is not published gets
	 * a maker only when one exists already, so no public profile is made
	 * for drafts alone. Never throws: a tool whose maker cannot be found or
	 * made is written without one, and the sweep tries again.
	 */
	brandIdFor: (tool: MakerTool) => Promise<string | undefined>;
	/**
	 * The profile a maker has already, or null; nothing is made or written.
	 * For tools that are not published: a news outlet they join keeps its
	 * news mark, so it is not listed as a tool maker with nothing public.
	 */
	knownMaker: (ref: OutletRef, name: string) => Promise<LinkedPublisher | null>;
	/**
	 * The profile of a maker of a published tool, made when no publisher has
	 * it yet. A news outlet it joins is a tool maker now and loses its mark.
	 */
	makerFor: (ref: OutletRef, name: string) => Promise<LinkedPublisher>;
	/**
	 * The publishers `brandIds` name each have a published tool: a news
	 * outlet among them (a draft of it was published since it joined) loses
	 * its mark, unless this is a dry run. A publisher whose write fails is
	 * logged, counted in `errors` and keeps its mark; the others go on.
	 * `unmarked` counts every news outlet this linker took the mark off
	 * since the last call, through this step or because a published tool
	 * joined it, each once: a sweep calls it at its end for the whole run.
	 */
	toolMakers: (
		brandIds: readonly unknown[],
		options?: Pick<SweepOptions, "dryRun">
	) => Promise<ToolMakerCounts>;
}

/** What taking the news mark off the tool makers did. */
export interface ToolMakerCounts extends Pick<SweepCounts, "errors"> {
	/**
	 * News outlets that lost their mark (in a dry run, would lose it), by
	 * either door, each once.
	 */
	unmarked: number;
}

const MIN_HANDLE = 3;

/**
 * A publisher whose slug is a code account's handle ("supabase" for
 * github.com/supabase), unless it is plainly another account's publisher
 * on the same platform.
 */
function byHandle(
	publishers: PublisherIndex,
	ref: OutletRef
): Publisher | null {
	if (!(ref.account && CODE_PLATFORMS.has(ref.platform))) {
		return null;
	}
	const handle = outletSlug(ref.account);
	const publisher =
		handle.length >= MIN_HANDLE ? publishers.withSlug(handle) : null;
	if (!publisher) {
		return null;
	}
	// The owner of its avatar counts here even when the publisher is only a
	// product of that owner: it is still another account's publisher.
	const keys = [
		...publisherOutletKeys(publisher),
		publisher.outletKey ?? "",
		avatarKey(publisher) ?? "",
	];
	const elsewhere = keys.some(
		(key) => key.startsWith(`${ref.host}/`) && key !== ref.key
	);
	return elsewhere ? null : publisher;
}

export function createMakerLinker(deps: MakerLinkDeps): MakerLinker {
	const { book } = deps;
	let voting: Promise<MakerVotes> | undefined;
	/** The slugs of the news outlets unmarked since `toolMakers` last counted. */
	const unmarkedSlugs = new Set<string>();

	const votes = (): Promise<MakerVotes> => {
		voting ??= deps.Entry
			? loadMakerVotes(deps.Entry).catch((error: unknown) => {
					deps.log(`makers: no votes, ${errorMessage(error)}`);
					return new MakerVotes();
				})
			: Promise.resolve(new MakerVotes());
		return voting;
	};

	/** The publisher a maker already is, or null. */
	const existing = async (
		ref: OutletRef,
		name: string
	): Promise<Publisher | null> => {
		const publishers = await book.index();
		const found = publishers.find(ref)?.publisher;
		if (found) {
			return found;
		}
		const known =
			(await votes()).publisherOf(ref, publishers) ??
			(ref.platform === "site"
				? publishers.findByName(ref, name)
				: byHandle(publishers, ref));
		if (known) {
			// Found by its tools or its name: later tools of this maker in the
			// run find it by its key.
			publishers.remember(known, ref.key);
		}
		return known;
	};

	/**
	 * A publisher with a published tool is a tool maker: a news outlet loses
	 * its mark. `why` says which tool or key showed it, for the log.
	 */
	const markToolMaker = async (
		publisher: Publisher,
		why: string,
		options: Pick<SweepOptions, "dryRun"> = {}
	): Promise<boolean> => {
		const unmarked = await book.unmarkNews(publisher, options);
		if (unmarked) {
			unmarkedSlugs.add(publisher.slug);
			const dry = book.dryRun || options.dryRun === true;
			deps.log(
				`maker${dry ? " (dry run)" : ""}: ${publisher.name} now makes tools (${why})`
			);
		}
		return unmarked;
	};

	const make = async (
		ref: OutletRef,
		name: string
	): Promise<LinkedPublisher> => {
		const found = await existing(ref, name);
		if (found) {
			await markToolMaker(found, ref.key);
			return linkedPublisher(found, false);
		}
		// The picture a maker has without asking anyone: its GitHub avatar,
		// or the icon of its site.
		const { logo } = await outletProfile(ref);
		const { created, publisher } = await book.create(
			outletSlugCandidates(ref, name),
			{ ...(ref.website ? { website: ref.website } : {}), logo },
			name,
			// Another process made this maker first under the same slug.
			async (slug) => {
				const theirs = await book.findOne({ slug });
				return theirs && publisherOutletKeys(theirs).includes(ref.key)
					? theirs
					: null;
			}
		);
		if (created) {
			deps.log(
				`maker${book.dryRun ? " (dry run)" : ""}: ${publisher.name} (${ref.key}) at /publishers/${publisher.slug}`
			);
		}
		return linkedPublisher(publisher, created);
	};

	const makerFor = (ref: OutletRef, name: string): Promise<LinkedPublisher> => {
		const title = name || fallbackOutletName(ref);
		return book.once(
			ref.key,
			() => make(ref, title),
			ref.platform === "site" ? nameKey(title) : ""
		);
	};

	const knownMaker = async (
		ref: OutletRef,
		name: string
	): Promise<LinkedPublisher | null> => {
		const found = await existing(ref, name || fallbackOutletName(ref));
		return found ? linkedPublisher(found, false) : null;
	};

	const toolMakers: MakerLinker["toolMakers"] = async (brandIds, options) => {
		const publishers = await book.index();
		let errors = 0;
		for (const id of brandIds) {
			const publisher = publishers.get(String(id));
			if (!publisher) {
				continue;
			}
			try {
				await markToolMaker(publisher, "a tool published", options);
			} catch (error) {
				errors++;
				deps.log(
					`makers: ${publisher.slug} keeps its news mark, the write failed: ${errorMessage(error)}`
				);
			}
		}
		const counts: ToolMakerCounts = { errors, unmarked: unmarkedSlugs.size };
		unmarkedSlugs.clear();
		return counts;
	};

	return {
		knownMaker,
		makerFor,
		toolMakers,
		brandIdFor: async (tool) => {
			try {
				const found = makerOf(tool);
				if (!("ref" in found)) {
					return;
				}
				const name =
					makerNameOf(found.ref, tool.name) ?? fallbackOutletName(found.ref);
				const maker =
					tool.status === "published"
						? await makerFor(found.ref, name)
						: await knownMaker(found.ref, name);
				return maker?.brandId;
			} catch (error) {
				deps.log(
					`maker: none for ${tool.repoUrl ?? tool.homepageUrl}: ${errorMessage(error)}`
				);
				return;
			}
		},
	};
}

/** The maker linker of the real database. */
export async function loadMakerLinker(
	log: (line: string) => void,
	options: Pick<SweepOptions, "dryRun"> = {}
): Promise<MakerLinker> {
	const { Brand, Entry } = await import("@updatenight/db");
	return createMakerLinker({
		book: createPublisherBook(Brand, options),
		Entry,
		log,
	});
}

/**
 * The outlet and the maker linker of the real database and network, on one
 * book of publishers: what the pipeline uses, so a maker made for a tool
 * is the outlet a story of the same address finds in the same run.
 */
export async function loadPublisherLinkers(
	log: (line: string) => void
): Promise<{ makers: MakerLinker; outlets: OutletLinker }> {
	const { Brand, Entry } = await import("@updatenight/db");
	const { loadOutletNet } = await import("../outlets/outlet-profile.ts");
	const book = createPublisherBook(Brand);
	return {
		makers: createMakerLinker({ book, Entry, log }),
		outlets: createOutletLinker({ book, log, net: await loadOutletNet() }),
	};
}
