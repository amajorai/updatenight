import { expect, it } from "bun:test";
import {
	accountRemovalSteps,
	setAccountRemovalSteps,
} from "./account-removal-steps.ts";

it("refuses to delete an account until the API has handed over its steps", () => {
	expect(() => accountRemovalSteps()).toThrow("can not delete an account");

	const steps = {
		endPlan: () => Promise.resolve(),
		removeLinked: () => Promise.resolve(),
	};
	setAccountRemovalSteps(steps);
	expect(accountRemovalSteps()).toBe(steps);
});
