import { describe, expect, it } from "bun:test";
import { removalQuestion, rolesToGive } from "./member-roles";

describe("the roles a member of a publisher team can be given", () => {
	it("lets an owner hand the team over", () => {
		expect(rolesToGive("owner", "member")).toEqual(["owner", "admin"]);
		expect(rolesToGive("owner", "admin")).toEqual(["owner", "member"]);
	});

	it("lets an admin make nobody an owner", () => {
		expect(rolesToGive("admin", "member")).toEqual(["admin"]);
		expect(rolesToGive("admin", "admin")).toEqual(["member"]);
	});

	it("gives a plain member no choice, and changes no owner", () => {
		expect(rolesToGive("member", "member")).toEqual([]);
		expect(rolesToGive("owner", "owner")).toEqual([]);
		expect(rolesToGive("admin", "owner")).toEqual([]);
	});
});

describe("the question before a member goes", () => {
	it("names the person who is removed", () => {
		const question = removalQuestion("Ada", false);
		expect(question.title).toBe("Remove Ada from the team?");
		expect(question.actionLabel).toBe("Remove member");
	});

	it("says how to come back to somebody who leaves", () => {
		const question = removalQuestion("Ada", true);
		expect(question.title).toBe("Leave this publisher team?");
		expect(question.description).toContain("invites you again");
	});
});
