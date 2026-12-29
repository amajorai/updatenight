import { describe, expect, it } from "bun:test";
import { Save } from "./save.model";

const indexOn = (fields: Record<string, number>) =>
	Save.schema
		.indexes()
		.find(([keys]) => JSON.stringify(keys) === JSON.stringify(fields))?.[1];

describe("the unique indexes of saves", () => {
	it("keeps one save per team and entry, and leaves personal saves out", () => {
		// A personal save has organizationId null. A sparse index holds null, so
		// the second person who saved an entry was refused.
		const index = indexOn({ organizationId: 1, entryId: 1 });

		expect(index).toMatchObject({
			unique: true,
			partialFilterExpression: { organizationId: { $type: "string" } },
		});
		expect(index?.sparse).toBeUndefined();
	});

	it("keeps one personal save per person and entry", () => {
		expect(indexOn({ userId: 1, entryId: 1 })).toMatchObject({
			unique: true,
			partialFilterExpression: { organizationId: null },
		});
	});
});
