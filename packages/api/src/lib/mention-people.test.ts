import { describe, expect, it } from "bun:test";
import {
	MENTION_LIMIT,
	mentionHint,
	rankMentions,
	toMentionPerson,
	uniqueRows,
} from "./mention-people.ts";

const NOBODY: ReadonlySet<string> = new Set();

const row = (handle: string, displayName: string, userId = `u-${handle}`) => ({
	bio: "",
	displayName,
	handle,
	headline: "",
	userId,
});

const handlesOf = (rows: { handle: string }[]) => rows.map((one) => one.handle);

describe("the order of the @ list", () => {
	it("puts the exact handle first, then handle and name starts", () => {
		const rows = [
			row("zed", "Joann"),
			row("mary", "Bo Ann"),
			row("annie", "Annie"),
			row("ann", "Someone"),
			row("bob", "Ann Smith"),
		];

		expect(handlesOf(rankMentions(rows, "ANN", NOBODY))).toEqual([
			"ann",
			"annie",
			"bob",
			"mary",
			"zed",
		]);
	});

	it("finds the start of a name however its accents are written", () => {
		const apart = "José".normalize("NFD");
		const rows = [row("a", "Maria"), row("longhandle", `${apart} Silva`)];

		expect(handlesOf(rankMentions(rows, "José", NOBODY))[0]).toBe("longhandle");
		const joined = [row("a", "Maria"), row("longhandle", "José Silva")];
		expect(handlesOf(rankMentions(joined, apart, NOBODY))[0]).toBe(
			"longhandle"
		);
	});

	it("finds the start of a name that is typed without its accent", () => {
		for (const form of ["NFC", "NFD"]) {
			const rows = [
				row("a", "Maria Jose"),
				row("longhandle", "José Silva".normalize(form)),
			];

			expect(handlesOf(rankMentions(rows, "jose", NOBODY))[0]).toBe(
				"longhandle"
			);
		}
	});

	it("lifts people the viewer follows within the same fit only", () => {
		const rows = [row("anna", "Anna"), row("annb", "B"), row("bo", "Ann Bo")];
		const followed = new Set(["u-annb", "u-bo"]);

		expect(handlesOf(rankMentions(rows, "ann", followed))).toEqual([
			"annb",
			"anna",
			"bo",
		]);
	});

	it("puts shorter handles first and stops at the limit", () => {
		const rows = Array.from({ length: 30 }, (_, index) =>
			row(`ann${"x".repeat(30 - index)}`, "Ann")
		);
		const ranked = handlesOf(rankMentions(rows, "ann", NOBODY));

		expect(ranked).toHaveLength(MENTION_LIMIT);
		expect(ranked[0]).toBe("annx");
	});

	it("names a person found twice once", () => {
		const ada = row("ada", "Ada");
		expect(uniqueRows([ada], [ada, row("bo", "Bo")])).toHaveLength(2);
	});
});

describe("one person of the @ list", () => {
	it("hints with the headline, else a short start of the bio", () => {
		expect(mentionHint({ bio: "x", headline: " Builds  CLIs " })).toBe(
			"Builds CLIs"
		);
		expect(mentionHint({ bio: null, headline: null })).toBe("");
		const long = mentionHint({ bio: "word ".repeat(40), headline: "" });
		expect(long.length).toBeLessThanOrEqual(80);
		expect(long.endsWith("…")).toBe(true);
	});

	it("carries only what the public profile shows", () => {
		const stored = {
			...row("ada", "Ada"),
			contactEmail: "ada@example.test",
		};
		const person = toMentionPerson(
			stored,
			new Set(["u-ada"]),
			new Map([["u-ada", "https://img.test/ada.png"]])
		);

		expect(person).toEqual({
			accountType: "builder",
			displayName: "Ada",
			followed: true,
			handle: "ada",
			hint: "",
			image: "https://img.test/ada.png",
		});
	});
});
