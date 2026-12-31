import { describe, expect, it } from "bun:test";
import { linksInText } from "./links-in-text.ts";

describe("linksInText", () => {
	it("leaves out the signs that follow a link", () => {
		for (const tail of [",", ".", ";", ":", "!", "?", "...", "'", "。"]) {
			expect(linksInText(`Try https://a.example/x${tail} now`)).toEqual([
				"https://a.example/x",
			]);
		}
	});

	it("takes a closing bracket off only when it is not part of the address", () => {
		const planet = "https://en.wikipedia.org/wiki/Mercury_(planet)";
		expect(linksInText(planet)).toEqual([planet]);
		expect(linksInText(`${planet}.`)).toEqual([planet]);
		expect(linksInText(`(see ${planet}).`)).toEqual([planet]);
		expect(linksInText("(https://a.example/x)")).toEqual([
			"https://a.example/x",
		]);
		expect(linksInText("[A](https://a.example/x), and more")).toEqual([
			"https://a.example/x",
		]);
	});

	it("keeps signs inside an address and a slash at its end", () => {
		const links = [
			"https://a.example/x?q=1,2&v=1.0#top",
			"https://b.example/a/",
		];
		expect(linksInText(links.join("\n"))).toEqual(links);
	});

	it("lists a link once and leaves out what is not an address", () => {
		expect(
			linksInText("https://a.example/x, https://a.example/x and https://...")
		).toEqual(["https://a.example/x"]);
		expect(linksInText("no links here")).toEqual([]);
	});
});
