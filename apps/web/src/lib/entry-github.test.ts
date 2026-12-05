import { describe, expect, test } from "bun:test";
import {
	formatStars,
	isGithubCardCopy,
} from "@updatenight/ui/components/entry-card-media";
import { entryGithub } from "./catalog-entry";

describe("entryGithub", () => {
	test("reads the repository and its stars from an API item", () => {
		expect(
			entryGithub({
				repoUrl: "https://github.com/vercel/next.js",
				github: { stars: 143_942 },
			})
		).toEqual({ repo: { owner: "vercel", repo: "next.js" }, stars: 143_942 });
	});

	test("keeps the repository when the stars were not read yet", () => {
		expect(
			entryGithub({ repoUrl: "https://www.github.com/acme/ui.git" })
		).toEqual({ repo: { owner: "acme", repo: "ui" } });
		expect(
			entryGithub({ repoUrl: "https://github.com/acme/ui/tree/main" })
		).toEqual({ repo: { owner: "acme", repo: "ui" } });
	});

	test("a repository with no stars yet still shows its count", () => {
		expect(
			entryGithub({
				repoUrl: "https://github.com/acme/ui",
				github: { stars: 0 },
			})
		).toEqual({ repo: { owner: "acme", repo: "ui" }, stars: 0 });
	});

	test("answers nothing for an entry without a GitHub repository", () => {
		expect(entryGithub({})).toBeUndefined();
		expect(
			entryGithub({ repoUrl: "https://gitlab.com/acme/ui" })
		).toBeUndefined();
		expect(entryGithub({ repoUrl: "https://github.com/acme" })).toBeUndefined();
		expect(entryGithub({ repoUrl: 42, github: { stars: 5 } })).toBeUndefined();
	});

	test("drops a star count that is not a number of stars", () => {
		const repoUrl = "https://github.com/acme/ui";
		for (const stars of ["12", -1, Number.NaN, null]) {
			expect(entryGithub({ repoUrl, github: { stars } })).toEqual({
				repo: { owner: "acme", repo: "ui" },
			});
		}
	});
});

describe("formatStars", () => {
	test("shortens a count the way a card shows it", () => {
		expect(formatStars(950)).toBe("950");
		expect(formatStars(8234)).toBe("8.2K");
		expect(formatStars(143_942)).toBe("143.9K");
		expect(formatStars(1_400_000)).toBe("1.4M");
	});
});

describe("isGithubCardCopy", () => {
	test("knows our stored copy of a GitHub preview card", () => {
		expect(
			isGithubCardCopy("https://cdn.example.com/covers/tool/next-js-card.png")
		).toBe(true);
		expect(
			isGithubCardCopy("https://cdn.example.com/covers/tool/next-js-og.png?v=1")
		).toBe(false);
		expect(isGithubCardCopy("not a url")).toBe(false);
		expect(isGithubCardCopy(undefined)).toBe(false);
	});
});
