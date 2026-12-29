import { describe, expect, it } from "bun:test";
import { Launch } from "./launch.model";

type Index = [Record<string, unknown>, Record<string, unknown>];

function indexOn(keys: Record<string, number>) {
	return (Launch.schema.indexes() as Index[]).find(
		([found]) => JSON.stringify(found) === JSON.stringify(keys)
	);
}

describe("the indexes of a launch", () => {
	it("never let two launches hold one place of a day", () => {
		expect(indexOn({ day: 1, lane: 1, place: 1 })?.[1]).toMatchObject({
			unique: true,
			partialFilterExpression: { place: { $type: "number" } },
		});
	});

	it("allow one open launch per project and one row per checkout", () => {
		expect(indexOn({ openFor: 1 })?.[1]).toMatchObject({
			unique: true,
			partialFilterExpression: { openFor: { $type: "string" } },
		});
		expect(indexOn({ checkoutKey: 1 })?.[1]).toMatchObject({
			unique: true,
			partialFilterExpression: { checkoutKey: { $type: "string" } },
		});
	});

	it("cover the day lists and an owner's own launches", () => {
		expect(indexOn({ status: 1, day: -1 })).toBeDefined();
		expect(indexOn({ ownerId: 1, day: -1 })).toBeDefined();
	});
});
