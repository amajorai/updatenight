/**
 * The maker linker and the maker sweep on in-memory collections, for the
 * maker tests. Tests only.
 */
import type { Doc } from "../bulk/fake-store.ts";
import { FakeEntries, fakeBrands } from "../outlets/fake-outlets.ts";
import {
	createPublisherBook,
	type PublisherBook,
} from "../outlets/publisher-book.ts";
import { linkEntryMakers } from "./backfill.ts";
import { createMakerLinker } from "./maker-link.ts";

/** A maker linker over `brands`, voting with `tools`, and what it logged. */
export function makerSetup(
	brands: Doc[] = [],
	tools: Doc[] = [],
	dryRun = false
) {
	const Brand = fakeBrands(brands);
	const Entry = new FakeEntries(tools);
	const lines: string[] = [];
	const log = (line: string) => lines.push(line);
	const book = createPublisherBook(Brand, { dryRun });
	const makers = createMakerLinker({ book, Entry, log });
	return { book, Brand, Entry, lines, log, makers };
}

/**
 * A sweep over in-memory collections, each run on a book of its own like
 * the command line's. `bookDryRun` is the dry flag of the book, by default
 * the sweep's; `books` holds the book of every run, in order.
 */
export function sweepSetup(
	tools: Doc[],
	brands: Doc[] = [],
	dryRun = false,
	bookDryRun = dryRun
) {
	const Brand = fakeBrands(brands);
	const Entry = new FakeEntries(tools);
	const lines: string[] = [];
	const log = (line: string) => lines.push(line);
	const books: PublisherBook[] = [];
	const run = (limit?: number) => {
		const book = createPublisherBook(Brand, { dryRun: bookDryRun });
		books.push(book);
		return linkEntryMakers(
			{ Entry, log, makers: createMakerLinker({ book, Entry, log }) },
			{ dryRun, ...(limit ? { limit } : {}) }
		);
	};
	return { books, Brand, Entry, lines, run };
}

/** A published tool with these fields. */
export function publishedTool(fields: Doc): Doc {
	return { kind: "tool", status: "published", ...fields };
}

/** The id of the brand with this slug. */
export const idOf = (brands: ReturnType<typeof fakeBrands>, slug: string) =>
	brands.one({ slug })?._id as string;
