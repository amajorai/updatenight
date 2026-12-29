import { describe, expect, it } from "bun:test";
import { resumeSuggestions } from "./resume-text.ts";

function valuesOf(text: string) {
	const found: Record<string, string[]> = {};
	for (const { field, value } of resumeSuggestions(text).fields) {
		found[field] = [...(found[field] ?? []), value];
	}
	return found;
}

const RESUME = `ADA LOVELACE
Senior Software Engineer
London, United Kingdom | ada@example.test | +44 20 7946 0958
https://linkedin.com/in/ada-1234567890
www.ada.example

Summary
I build calm tools. Write to ada@example.test or 555-123-4567.
Ten years of compilers.

Experience
Engine Company, 2015 - 2020

Technical skills:
Languages: Rust, TypeScript, rust
- PostgreSQL | Docker

Education
Some school`;

describe("resumeSuggestions", () => {
	it("finds the fields of a plain resume", () => {
		expect(valuesOf(RESUME)).toEqual({
			displayName: ["Ada Lovelace"],
			headline: ["Senior Software Engineer"],
			bio: ["I build calm tools. Write to or . Ten years of compilers."],
			location: ["London, United Kingdom"],
			skills: ["Rust, TypeScript, PostgreSQL, Docker"],
			websiteUrl: [
				"https://www.ada.example/",
				"https://linkedin.com/in/ada-1234567890",
			],
		});
	});

	it("never suggests an email address or a phone number", () => {
		const text = JSON.stringify(resumeSuggestions(RESUME));
		expect(text).not.toContain("@");
		expect(text).not.toContain("7946");
		expect(text).not.toContain("555-123");
	});

	it("keeps years in the about text", () => {
		expect(valuesOf("Profile\nAt one firm 2015 - 2020.").bio).toEqual([
			"At one firm 2015 - 2020.",
		]);
	});

	it("finds nothing in a text that is no resume", () => {
		expect(
			resumeSuggestions("the quick brown fox\njumps over 12 dogs.")
		).toEqual({ fields: [], projects: [] });
	});

	it("reads a heading with a colon", () => {
		expect(valuesOf("Skills :\nRust, Go").skills).toEqual(["Rust, Go"]);
	});

	it("stays fast on lines made of spaces", () => {
		const text = `a${" ".repeat(390)}b\n`.repeat(1500);
		const started = performance.now();
		resumeSuggestions(text);
		expect(performance.now() - started).toBeLessThan(1000);
	});

	it("keeps skills short and at most twelve", () => {
		const skills = Array.from({ length: 30 }, (_, index) => `skill ${index}`);
		const [value] =
			valuesOf(`Skills\n${"x".repeat(33)}, ${skills.join(", ")}`).skills ?? [];
		expect(value?.split(", ")).toEqual(skills.slice(0, 12));
	});
});
