import { describe, expect, it } from "bun:test";
import { answerOnLastStep } from "./ai-last-step.ts";

describe("answerOnLastStep", () => {
	const prepare = answerOnLastStep(6);

	it("keeps the tools on before the last step", () => {
		for (const stepNumber of [0, 1, 4]) {
			expect(prepare({ stepNumber })).toEqual({});
		}
	});

	it("turns the tools off on the last step", () => {
		expect(prepare({ stepNumber: 5 })).toEqual({ toolChoice: "none" });
	});
});
