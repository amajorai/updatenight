import { describe, expect, it } from "bun:test";
import { nameLinker } from "./name-links";

const lookup = {
	output: {
		results: [{ name: "gridcn", path: "/libraries/gridcn", tagline: "" }],
	},
	state: "output-available",
	type: "tool-searchCatalog",
};
const answer = (...parts: unknown[]) => ({ id: "a", parts, role: "assistant" });
const text = (value: string) => ({ text: value, type: "text" });
const linked = text("[gridcn](/libraries/gridcn) fits.");

describe("the names in the chat's answers", () => {
	it("links a name the answer looked up and did not link", () => {
		const [shown] = nameLinker()([answer(lookup, text("gridcn fits."))]);
		expect(shown?.parts).toEqual([lookup, linked]);
	});

	it("knows the lookups of earlier answers, not of later ones", () => {
		const shown = nameLinker()([
			answer(text("gridcn fits.")),
			answer(lookup),
			{ id: "q", parts: [text("gridcn?")], role: "user" },
			answer(text("gridcn fits.")),
		]);
		expect(shown[0]?.parts).toEqual([text("gridcn fits.")]);
		expect(shown[2]?.parts).toEqual([text("gridcn?")]);
		expect(shown[3]?.parts).toEqual([linked]);
	});

	it("takes the names the server adds and the ones a task linked", () => {
		const sources = [
			{
				data: {
					links: [{ href: "/libraries/gridcn", name: "gridcn", rank: 1 }],
				},
				type: "data-name-links",
			},
			{
				output: { result: "See [gridcn](/libraries/gridcn).", state: "done" },
				type: "tool-runTask",
			},
		];
		for (const source of sources) {
			const [shown] = nameLinker()([answer(text("**gridcn** fits."), source)]);
			expect(shown?.parts[0]).toEqual(
				text("**[gridcn](/libraries/gridcn)** fits.")
			);
		}
	});

	it("keeps the objects of answers that did not change", () => {
		const link = nameLinker();
		const first = answer(lookup, text("gridcn fits."));
		const before = link([first]);
		const after = link([first, answer(text("More"))]);
		expect(after[0]).toBe(before[0] as never);
	});
});
