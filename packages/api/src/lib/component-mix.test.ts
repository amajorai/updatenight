import { describe, expect, it } from "bun:test";
import { COMPONENT_SHARE_CARD_URL } from "@updatenight/types/component-library";
import { componentMixPipeline } from "./component-mix.ts";

const filter = { status: "published", kind: "component" };

describe("componentMixPipeline", () => {
	it("matches the list filter first, so the text index can serve a search", () => {
		const search = { ...filter, $text: { $search: "button" } };
		const [first] = componentMixPipeline(search, { skip: 0, limit: 48 });
		expect(first).toEqual({ $match: search });
	});

	it("takes turns between libraries, pictured components first", () => {
		const stages = componentMixPipeline(filter, { skip: 0, limit: 48 });
		expect(stages).toContainEqual({
			$setWindowFields: {
				partitionBy: "$library",
				sortBy: { turnKey: 1 },
				output: { turn: { $documentNumber: {} } },
			},
		});
		expect(stages).toContainEqual({
			$sort: { pictured: -1, turn: 1, hash: 1, _id: 1 },
		});
	});

	it("does not count a share card as a picture", () => {
		const stages = JSON.stringify(
			componentMixPipeline(filter, { skip: 0, limit: 48 })
		);
		expect(stages).toContain(JSON.stringify(COMPONENT_SHARE_CARD_URL.source));
	});

	it("pages after the order is fixed and answers ids only", () => {
		const stages = componentMixPipeline(filter, { skip: 96, limit: 48 });
		expect(stages.slice(-3)).toEqual([
			{ $skip: 96 },
			{ $limit: 48 },
			{ $project: { _id: 1 } },
		]);
	});
});
