import { describe, expect, test } from "bun:test";
import { NO_INDEX } from "../site";
import { personMetadata } from "./person-metadata";

const MEI = {
	bio: "I make small tools.",
	displayName: "Mei",
	handle: "mei",
	headline: "Builder of tiny apps",
	isPublic: true,
};

describe("personMetadata", () => {
	test("a public profile has its own canonical, line and share card", () => {
		const data = personMetadata(MEI, true);
		expect(data.alternates?.canonical).toBe("/people/mei");
		expect(data.description).toBe("Builder of tiny apps");
		expect(data.twitter?.images).toEqual(["/og/person/mei"]);
		expect(data.robots).toEqual({ index: true, follow: true });
		expect(personMetadata({ ...MEI, headline: " " }).description).toBe(MEI.bio);
	});

	test("it stays out of the index while people pages are closed", () => {
		expect(personMetadata(MEI, false).robots).toEqual(NO_INDEX);
	});

	test("a hidden profile gives its tab title only, never indexed", () => {
		expect(personMetadata({ ...MEI, isPublic: false }, true)).toEqual({
			robots: NO_INDEX,
			title: "Mei",
		});
	});
});
