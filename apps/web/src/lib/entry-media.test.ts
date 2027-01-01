import { describe, expect, it } from "bun:test";
import { entryMedia } from "./entry-media";

const STORE = "https://images.updatenight.com";
const image = (name: string) => ({
	height: 600,
	kind: "image" as const,
	url: `${STORE}/entries/${name}`,
	width: 1000,
});
const video = {
	kind: "video" as const,
	poster: `${STORE}/entries/e1-v1.png`,
	url: "https://acme.dev/hero.mp4",
};

function urls(entry: Parameters<typeof entryMedia>[0]): string[] {
	return entryMedia(entry).map((piece) => piece.url);
}

describe("entryMedia", () => {
	it("shows the videos, then the photo of the page, then the source's pictures", () => {
		expect(
			urls({
				media: [video, image("e1-1.png"), image("e1-2.png")],
				name: "Acme",
				ogImage: `${STORE}/covers/tool/acme.jpg`,
				screenshots: [`${STORE}/covers/tool/acme.jpg`],
			})
		).toEqual([
			video.url,
			`${STORE}/covers/tool/acme.jpg`,
			`${STORE}/entries/e1-1.png`,
			`${STORE}/entries/e1-2.png`,
		]);
	});

	it("does not repeat a source picture through its cover copy or its original address", () => {
		expect(
			urls({
				media: [image("e1-1.png")],
				name: "Acme",
				ogImage: "https://acme.dev/og.png",
				screenshots: [
					`${STORE}/covers/tool/acme-og.png`,
					`${STORE}/covers/tool/acme-readme.png`,
				],
			})
		).toEqual([`${STORE}/entries/e1-1.png`]);
	});

	it("knows a cover copy by its name when the address has a version", () => {
		const photo = `${STORE}/covers/tool/acme.jpg?v=my4aszsh`;
		expect(
			urls({
				media: [image("e1-1.png")],
				name: "Acme",
				ogImage: photo,
				screenshots: [
					photo,
					`${STORE}/covers/tool/acme-og.png?v=my4aszsh`,
					`${STORE}/covers/tool/acme-readme.gif?v=my4aszsh`,
				],
			})
		).toEqual([photo, `${STORE}/entries/e1-1.png`]);
	});

	it("does not repeat the share picture of a website next to our copy of it", () => {
		const copy = `${STORE}/covers/tool/acme-og.png?v=my4aszsh`;
		const readme = `${STORE}/covers/tool/acme-readme.png?v=my4aszsh`;
		for (const original of [
			"https://acme.dev/og.png",
			"https://acme.dev/media/og-image.png?v=2",
			"https://acme.dev/assets/social-preview.png",
		]) {
			expect(
				urls({
					name: "Acme",
					ogImage: copy,
					screenshots: [copy, readme, original],
				})
			).toEqual([copy, readme]);
		}
		// Another picture of the website stays, and so does a share picture we
		// have no copy of.
		const hero = "https://acme.dev/images/hero-light.png";
		expect(
			urls({ name: "Acme", ogImage: copy, screenshots: [copy, hero] })
		).toEqual([copy, hero]);
		expect(
			urls({
				name: "Acme",
				ogImage: readme,
				screenshots: [readme, "https://acme.dev/og.png"],
			})
		).toEqual([readme, "https://acme.dev/og.png"]);
	});

	it("keeps the catalog pictures of an entry whose source has only a video", () => {
		expect(
			urls({
				media: [video],
				name: "Acme",
				ogImage: "https://acme.dev/og.png",
				screenshots: ["https://opengraph.githubassets.com/1/acme/tool"],
			})
		).toEqual([video.url, "https://acme.dev/og.png"]);
	});

	it("describes every piece", () => {
		expect(
			entryMedia({ media: [video, image("e1-1.png")], name: "Acme" }).map(
				(piece) => piece.alt
			)
		).toEqual(["A video of Acme", "A picture of Acme"]);
		expect(entryMedia({ name: "Acme" })).toEqual([]);
	});
});
