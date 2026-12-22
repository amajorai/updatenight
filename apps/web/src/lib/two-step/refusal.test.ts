import { describe, expect, test } from "bun:test";
import {
	digestOf,
	refusalDigest,
	refusalInText,
	refusalOfError,
	refusalText,
	twoStepRefusal,
} from "./refusal.ts";

const ROLE_CHANGE = {
	action: "PATCH /admin/users/64f0a1b2c3d4e5f6a7b8c9d0/role",
	code: "TWO_STEP_CONFIRM",
	error: "anything",
	methods: ["passkey", "app", "recovery"],
};

describe("two-step refusals", () => {
	test("survive the trip through an error digest", () => {
		const refusal = twoStepRefusal(ROLE_CHANGE);
		expect(refusal?.action).toBe(ROLE_CHANGE.action);
		const error = Object.assign(new Error("hidden"), {
			digest: refusal ? refusalDigest(refusal) : "",
		});
		expect(refusalOfError(error)).toEqual(refusal);
	});

	test("survive the trip as the error text of an action", () => {
		const text = refusalText(ROLE_CHANGE);
		expect(text).toStartWith("Confirm it is you to go on [");
		expect(refusalInText(text)).toEqual(twoStepRefusal(ROLE_CHANGE));
		expect(refusalOfError(new Error(text ?? ""))?.action).toBe(
			ROLE_CHANGE.action
		);
	});

	test("without an action or methods stay without them", () => {
		const refusal = refusalOfError({
			digest: digestOf({ code: "TWO_STEP_SETUP" }),
		});
		expect(refusal?.code).toBe("TWO_STEP_SETUP");
		expect(refusal?.action).toBeUndefined();
		expect(refusal?.methods).toEqual([]);
	});

	test("are not read out of other answers and errors", () => {
		for (const body of [null, undefined, "no", {}, { code: "toString" }]) {
			expect(twoStepRefusal(body)).toBeNull();
			expect(digestOf(body)).toBeUndefined();
			expect(refusalText(body)).toBeNull();
		}
		expect(refusalOfError(new Error("no"))).toBeNull();
		expect(refusalOfError({ digest: "3172839" })).toBeNull();
		expect(refusalOfError(null)).toBeNull();
		expect(refusalInText("Not found [404;x;y]")).toBeNull();
		expect(refusalInText(undefined)).toBeNull();
	});
});
