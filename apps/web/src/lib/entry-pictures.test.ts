import { describe, expect, it } from "bun:test";
import { entryFeedPicture } from "./catalog-entry";
import {
	ENTRY_PICTURES_MAX,
	entryPictures,
	githubCardRepo,
} from "./entry-pictures";

const R2 = "https://images.updatenight.com/covers/tool";
const GITHUB_CARD = "https://opengraph.githubassets.com/abc/owner/repo";

describe("the repository of GitHub's preview card", () => {
	const github = { repo: { owner: "acme", repo: "kit" } } as Parameters<
		typeof githubCardRepo
	>[1];

	it("reads it from the address, or from the entry for our copy", () => {
		expect(githubCardRepo(GITHUB_CARD, github)).toEqual({
			owner: "owner",
			repo: "repo",
		});
		expect(githubCardRepo(`${R2}/kit-card.png`, github)).toEqual({
			owner: "acme",
			repo: "kit",
		});
	});

	it("is nothing for a real picture, or a copy whose repository is unknown", () => {
		expect(githubCardRepo(`${R2}/kit.jpg`, github)).toBeUndefined();
		expect(githubCardRepo(`${R2}/kit-card.png`, undefined)).toBeUndefined();
	});
});

describe("the pictures of a catalog entry on its feed row", () => {
	it("shows the stored gallery in its order, not the og address again", () => {
		expect(
			entryPictures({
				ogImage: "https://acme.dev/og.png",
				screenshots: [
					`${R2}/acme.jpg`,
					`${R2}/acme-og.png`,
					`${R2}/acme-readme.png`,
				],
			})
		).toEqual([`${R2}/acme.jpg`, `${R2}/acme-og.png`, `${R2}/acme-readme.png`]);
	});

	it("shows the one feed picture when the gallery has fewer than 2", () => {
		expect(entryPictures({ ogImage: "https://acme.dev/og.png" })).toEqual([
			"https://acme.dev/og.png",
		]);
		const single = {
			ogImage: "https://acme.dev/og.png",
			screenshots: [`${R2}/acme.jpg`],
		};
		expect(entryPictures(single)).toEqual([entryFeedPicture(single) ?? ""]);
		expect(entryPictures({ screenshots: [] })).toEqual([]);
		expect(entryPictures({})).toEqual([]);
	});

	it("keeps GitHub preview cards out of the gallery, shown only when there is nothing else", () => {
		expect(entryPictures({ ogImage: GITHUB_CARD })).toEqual([GITHUB_CARD]);
		expect(
			entryPictures({
				ogImage: GITHUB_CARD,
				screenshots: [GITHUB_CARD, `${R2}/repo-card.png`],
			})
		).toEqual([GITHUB_CARD]);
		expect(
			entryPictures({
				screenshots: [
					GITHUB_CARD,
					`${R2}/repo-card.png`,
					`${R2}/repo.jpg`,
					`${R2}/repo.jpg`,
				],
			})
		).toEqual([`${R2}/repo.jpg`]);
	});

	it("keeps at most four", () => {
		const screenshots = Array.from(
			{ length: 7 },
			(_, index) => `${R2}/many-${index}.jpg`
		);
		expect(entryPictures({ screenshots })).toHaveLength(ENTRY_PICTURES_MAX);
	});
});
