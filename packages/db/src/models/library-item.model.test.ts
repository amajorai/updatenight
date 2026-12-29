import { expect, it } from "bun:test";
import { LibraryItem } from "./library-item.model";

it("keeps one save per person for every address key of a page", () => {
	const index = LibraryItem.schema
		.indexes()
		.find(([keys]) => "pageKeys" in keys);

	expect(index?.[0]).toEqual({ userId: 1, pageKeys: 1 });
	// Saves from before the field have no keys, so they are not in the index.
	expect(index?.[1]).toMatchObject({
		unique: true,
		partialFilterExpression: { pageKeys: { $exists: true } },
	});
	expect(new LibraryItem({}).get("pageKeys")).toBeUndefined();
});
