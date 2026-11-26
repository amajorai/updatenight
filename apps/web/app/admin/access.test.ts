import { describe, expect, it } from "bun:test";
import { canAccessAdmin } from "./access.ts";

describe("admin page access", () => {
	it("allows admins to open the admin console", () => {
		expect(canAccessAdmin("admin")).toBe(true);
	});

	it.each([
		"editor",
		"user",
		"owner",
		null,
		undefined,
	])("keeps %s out of admin controls", (role) => {
		expect(canAccessAdmin(role)).toBe(false);
	});
});
