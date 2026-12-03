/**
 * In-memory stand-ins for the outlet tests: the Brand and News collections
 * with their unique indexes, and a network that answers from a table.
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

/** Brand, with the unique slug and the unique, partial outletKey. */
export function fakeBrands(seed: readonly Doc[] = []): FakeCollection {
	const brands = new FakeCollection("brand", [["slug"], ["outletKey"]]);
	for (const doc of seed) {
		brands.seed(doc);
	}
	return brands;
}

/** News, with the updateMany the sweep writes through. */
export class FakeNews extends FakeCollection {
	constructor(seed: readonly Doc[] = []) {
		super("news");
		for (const doc of seed) {
			this.seed(doc);
		}
	}

	async updateMany(filter: Doc, update: UpdateSpec) {
		const ids = this.docs
			.filter((doc) => matches(doc, filter))
			.map((doc) => doc._id);
		for (const id of ids) {
			await this.updateOne({ _id: id }, update);
		}
		return { modifiedCount: ids.length };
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
