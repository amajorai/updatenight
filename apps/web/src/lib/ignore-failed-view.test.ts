import { describe, expect, test } from "bun:test";
import { ignoreFailedView } from "./ignore-failed-view";

describe("ignoreFailedView", () => {
	test("a view that cannot be counted causes no error", async () => {
		const failed = Promise.reject(
			new Error("An unexpected response was received from the server.")
		);
		expect(await ignoreFailedView(failed)).toBeUndefined();
	});

	test("waits for a view that is counted", async () => {
		let counted = false;
		await ignoreFailedView(
			Promise.resolve().then(() => {
				counted = true;
			})
		);
		expect(counted).toBe(true);
	});
});
