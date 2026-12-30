import { describe, expect, it } from "bun:test";
import { switchProblem } from "./switch-publisher";

describe("switching the active publisher", () => {
	it("has no problem when it worked", async () => {
		expect(await switchProblem(Promise.resolve({ error: null }))).toBeNull();
	});

	it("says so when the connection is lost", async () => {
		const lost = Promise.reject(new TypeError("Failed to fetch"));
		const problem = await switchProblem(lost);
		expect(problem).toBeTruthy();
		expect(problem).not.toContain("Failed to fetch");
	});

	it("says why the server refused, or at least that it did", async () => {
		const refused = (error: { message?: string }) =>
			switchProblem(Promise.resolve({ error }));
		expect(await refused({ message: "You are not a member" })).toBe(
			"You are not a member"
		);
		expect(await refused({})).toBe("Try again in a moment.");
	});
});
