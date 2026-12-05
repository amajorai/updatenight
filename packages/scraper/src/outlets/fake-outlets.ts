/**
 * In-memory stand-ins for the outlet and maker tests: the Brand, News and
 * Entry collections with their unique indexes, and a network that answers
 * from a table.
 * Tests only.
 */
import type { TextRequest, TextResponse } from "../auto/http.ts";
import {
	type Doc,
	FakeCollection,
	matches,
	type UpdateSpec,
} from "../bulk/fake-store.ts";
import type { OutletNet } from "./outlet-profile.ts";

interface UpdateOptions {
	timestamps?: boolean;
}

/**
 * An update as a mongoose model with timestamps writes it: with
 * `updatedAt` set to now, unless it asks for `timestamps: false`.
 */
function stamped(update: UpdateSpec, options: UpdateOptions = {}): UpdateSpec {
	return options.timestamps === false
		? update
		: { ...update, $set: { ...update.$set, updatedAt: new Date() } };
}

/**
 * Brand, with the unique slug and the unique, partial outletKey. Its
 * updateOne stamps like the real model.
 */
export class FakeBrands extends FakeCollection {
	constructor(seed: readonly Doc[] = []) {
		super("brand", [["slug"], ["outletKey"]]);
		for (const doc of seed) {
			this.seed(doc);
		}
	}

	override updateOne(filter: Doc, update: UpdateSpec, options?: UpdateOptions) {
		return super.updateOne(filter, stamped(update, options));
	}
}

export function fakeBrands(seed: readonly Doc[] = []): FakeBrands {
	return new FakeBrands(seed);
}

/**
 * A collection with the updateMany the sweeps write through, stamping
 * `updatedAt` like the real model.
 */
export class FakeSwept extends FakeCollection {
	constructor(prefix: string, seed: readonly Doc[] = []) {
		super(prefix);
		for (const doc of seed) {
			this.seed(doc);
		}
	}

	async updateMany(filter: Doc, update: UpdateSpec, options?: UpdateOptions) {
		const ids = this.docs
			.filter((doc) => matches(doc, filter))
			.map((doc) => doc._id);
		const written = stamped(update, options);
		for (const id of ids) {
			await this.updateOne({ _id: id }, written);
		}
		return { modifiedCount: ids.length };
	}
}

/** News, for the outlet sweep. */
export class FakeNews extends FakeSwept {
	constructor(seed: readonly Doc[] = []) {
		super("news", seed);
	}
}

/** Entry, for the maker sweep. */
export class FakeEntries extends FakeSwept {
	constructor(seed: readonly Doc[] = []) {
		super("entry", seed);
	}
}

export interface FakeNet extends OutletNet {
	/** Every address asked, in order. */
	asked: string[];
	/** Every picture handed to storeLogo, in order. */
	stored: string[];
}

/**
 * A network that answers each address from `table` (a string is a 200 with
 * that body; a missing address is a 404). `storage` is the R2 address
 * prefix; without it R2 counts as not configured. `fail` makes every
 * request throw, as a timeout does.
 */
export function fakeNet(
	table: Record<string, string | TextResponse> = {},
	options: { fail?: boolean; storage?: string } = {}
): FakeNet {
	const asked: string[] = [];
	const stored: string[] = [];
	const fetchText = (url: string, _request?: TextRequest) => {
		asked.push(url);
		if (options.fail) {
			return Promise.reject(new Error("The request timed out"));
		}
		const answer = table[url];
		if (typeof answer === "string") {
			return Promise.resolve({ status: 200, text: answer, url });
		}
		return Promise.resolve(answer ?? { status: 404, text: "", url });
	};
	const { storage } = options;
	return {
		asked,
		stored,
		fetchText,
		...(storage
			? {
					storeLogo: (outletKey: string, pictureUrl: string) => {
						stored.push(pictureUrl);
						return Promise.resolve(`${storage}/${outletKey}.png`);
					},
				}
			: {}),
	};
}
