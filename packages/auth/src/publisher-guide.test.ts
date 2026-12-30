import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { PUBLISHER_LIMITS } from "./publisher-limit";

const PAID_PLAN = /requires? a \*\*/;

const guide = readFileSync(
	new URL(
		"../../../apps/web/content/docs/user-guide/organizations.mdx",
		import.meta.url
	),
	"utf8"
);

describe("the guide about organizations", () => {
	it("names the number of publishers of every plan", () => {
		for (const [plan, limit] of Object.entries(PUBLISHER_LIMITS)) {
			const name = plan.charAt(0).toUpperCase() + plan.slice(1);
			expect(guide).toContain(`${name} ${limit}`);
		}
	});

	it("names every role, and the two an invitation can give", () => {
		for (const role of ["Owner", "Admin", "Member"]) {
			expect(guide).toContain(`| **${role}** |`);
		}
		expect(guide).toContain("(Member or Admin)");
	});

	it("does not ask for a paid plan", () => {
		expect(guide).not.toMatch(PAID_PLAN);
	});
});
