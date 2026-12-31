import { describe, expect, it } from "bun:test";
import { USERS_LISTED_MAX, usersShown } from "./users.ts";

describe("the count above the users list", () => {
	it("names every account when the list has them all", () => {
		expect(usersShown(0)).toBe("0 users");
		expect(usersShown(1)).toBe("1 user");
		expect(usersShown(99)).toBe("99 users");
	});

	it("says that older accounts are left out when the list is full", () => {
		expect(usersShown(USERS_LISTED_MAX)).toBe(
			"Newest 100 users. Search to find others."
		);
	});
});
