import { describe, expect, it } from "bun:test";
import { mentionHint, rankMentions } from "./mention-people.ts";

const row = (handle: string, displayName: string, userId = handle) => ({
	bio: "",
	displayName,
	handle,
	headline: "",
	userId,
});

describe("mention people", () => {
	it("puts the exact handle first, then handle and name starts", () => {
		const people = rankMentions(
			[
				row("mary", "Ann Mary"),
				row("annie", "Annie"),
				row("ann", "Someone"),
				row("bob", "Ann Smith"),
			],
			"ann",
			new Set(),
			new Map()
		);
		expect(people.map((person) => person.handle)).toEqual([
			"ann",
			"annie",
			"bob",
			"mary",
		]);
	});

	it("lifts people the viewer follows within the same fit", () => {
		const people = rankMentions(
			[row("anna", "Anna"), row("annb", "Annb")],
			"ann",
			new Set(["annb"]),
			new Map([["annb", "https://img.example/b.png"]])
		);
		expect(people[0]?.handle).toBe("annb");
		expect(people[0]?.followed).toBe(true);
		expect(people[0]?.image).toBe("https://img.example/b.png");
	});

	it("hints with the headline, else a short start of the bio", () => {
		expect(mentionHint({ bio: "x", headline: "Builds CLIs" })).toBe(
			"Builds CLIs"
		);
		const long = mentionHint({ bio: "word ".repeat(40), headline: "" });
		expect(long.length).toBeLessThanOrEqual(80);
		expect(long.endsWith("…")).toBe(true);
	});
});
