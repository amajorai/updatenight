import { beforeEach, describe, expect, it, mock } from "bun:test";
import {
	applyUpdate,
	type Doc,
	matchesFilter,
} from "@updatenight/db/testing/memory-mongo";

let users: Doc[] = [];
let readers: Doc[] = [];
// What another request does between the read of the account and the write.
let meanwhile: () => void = () => undefined;

const updateOne = mock((filter: Doc, update: Doc) => {
	meanwhile();
	const row = readers.find((item) => matchesFilter(item, filter));
	if (row) {
		applyUpdate(row, update);
	}
	return Promise.resolve({ matchedCount: row ? 1 : 0 });
});

mock.module("@updatenight/db", () => ({
	NewsletterSubscriber: { updateOne },
	User: {
		exists: (filter: Doc) =>
			Promise.resolve(
				users.some((user) => matchesFilter(user, filter)) ? { _id: 1 } : null
			),
	},
}));

const { freeOfGoneAccount } = await import("./gone-accounts.ts");

const stored = (userId?: string) => ({
	_id: "row-1",
	daily: true,
	email: "reader@example.com",
	forYou: true,
	status: "active" as const,
	...(userId && { userId }),
	weekly: true,
});

beforeEach(() => {
	users = [{ _id: "here" }];
	readers = [];
	meanwhile = () => undefined;
	updateOne.mockClear();
});

describe("a reader whose account was deleted", () => {
	it("loses the account and stays subscribed", async () => {
		readers = [stored("gone")];
		expect(await freeOfGoneAccount(stored("gone"))).toMatchObject({
			daily: true,
			forYou: false,
			status: "active",
			userId: undefined,
			weekly: true,
		});
		expect(readers).toEqual([{ ...stored(), forYou: false }]);
	});

	it("is never made of one whose account exists", async () => {
		readers = [stored("here")];
		expect(await freeOfGoneAccount(stored("here"))).toBeNull();
		expect(updateOne).not.toHaveBeenCalled();
		expect(readers).toEqual([stored("here")]);
	});

	it("stays with an account it was linked to meanwhile", async () => {
		readers = [stored("gone")];
		meanwhile = () => {
			readers = [stored("here")];
		};
		expect(await freeOfGoneAccount(stored("gone"))).toBeNull();
		expect(readers).toEqual([stored("here")]);
	});

	it("needs a row that names an account", async () => {
		expect(await freeOfGoneAccount(stored())).toBeNull();
		expect(updateOne).not.toHaveBeenCalled();
	});
});
