import { describe, expect, it } from "bun:test";
import { authRefusal } from "./auth-refusal.ts";

function thrown(name: string, statusCode: unknown, message: string): Error {
	return Object.assign(new Error(message), { name, statusCode });
}

describe("authRefusal", () => {
	it("keeps the words and the status of a refusal", () => {
		expect(
			authRefusal(thrown("APIError", 400, "You cannot ban yourself"))
		).toEqual({ error: "You cannot ban yourself", status: 400 });
	});

	it("leaves every other error alone", () => {
		for (const error of [
			thrown("APIError", 500, "Failed to create user"),
			thrown("APIError", undefined, "No status"),
			thrown("APIError", 401, ""),
			thrown("CastError", 400, "Cast to ObjectId failed"),
			"text",
			null,
		]) {
			expect(authRefusal(error)).toBeNull();
		}
	});
});
