import { describe, expect, it } from "bun:test";
import type { ModelMessage } from "ai";
import {
	answerOnLastStep,
	LAST_STEP_NOTE,
	withoutToolMarkup,
} from "./ai-last-step.ts";

describe("answerOnLastStep", () => {
	const prepare = answerOnLastStep(6);
	const messages: ModelMessage[] = [
		{ content: "Compare A and B", role: "user" },
	];

	it("keeps the tools on before the last step", () => {
		for (const stepNumber of [0, 1, 4]) {
			expect(prepare({ messages, stepNumber })).toEqual({});
		}
	});

	it("turns the tools off and asks for the answer on the last step", () => {
		expect(prepare({ messages, stepNumber: 5 })).toEqual({
			messages: [...messages, { content: LAST_STEP_NOTE, role: "user" }],
			toolChoice: "none",
		});
	});
});

describe("withoutToolMarkup", () => {
	it("keeps a plain result as it is", () => {
		expect(withoutToolMarkup("  Whisper is larger.  ")).toBe(
			"Whisper is larger."
		);
	});

	it("cuts off a tool call written out as text", () => {
		const leaked =
			'Phonon-2 is one file.\n\n<｜｜DSML｜｜ calls> <｜｜DSML｜｜ invoke name="searchPosts"> </｜｜DSML｜｜ calls>';
		expect(withoutToolMarkup(leaked)).toBe("Phonon-2 is one file.");
	});

	it("leaves nothing when the result is only markup", () => {
		expect(
			withoutToolMarkup("<｜tool▁calls▁begin｜><｜tool▁call▁begin｜>x")
		).toBe("");
	});
});
