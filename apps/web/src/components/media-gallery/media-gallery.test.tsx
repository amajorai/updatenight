import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import type { StackMedia } from "@/src/lib/media";
import {
	DOTS_MAX,
	isMovingPiece,
	shownPieces,
	videoBox,
} from "./gallery-pieces";
import { MediaGallery } from "./media-gallery";

const picture = (n: number): StackMedia => ({
	alt: `Picture ${n}`,
	height: 600,
	kind: "image",
	url: `https://images.example.com/${n}.png`,
	width: 1000,
});
const video: StackMedia = {
	alt: "The demo",
	height: 720,
	kind: "video",
	poster: "https://images.example.com/still.png",
	url: "https://acme.dev/demo.mp4",
	width: 1280,
};
const embed: StackMedia = {
	...video,
	alt: "The talk",
	kind: "embed",
	url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
};

function pictures(count: number): StackMedia[] {
	return Array.from({ length: count }, (_, n) => picture(n));
}

describe("shownPieces", () => {
	test("a picture that fails goes away, a video leaves its still", () => {
		const shown = shownPieces(
			[video, picture(1), picture(2)],
			[video.url, picture(1).url]
		);
		expect(shown.map(({ kind, url }) => [kind, url])).toEqual([
			["image", "https://images.example.com/still.png"],
			["image", picture(2).url],
		]);
		expect(shownPieces([video], [video.url, video.poster ?? ""])).toEqual([]);
	});

	test("leaves out an embed without a player and a repeat", () => {
		expect(
			shownPieces(
				[
					{ ...embed, url: "https://example.com/player" },
					embed,
					picture(1),
					picture(1),
				],
				[]
			)
		).toEqual([embed, picture(1)]);
	});
});

test("a video keeps its shape and fits the screen", () => {
	expect(videoBox({ height: 1000, width: 500 })).toEqual({
		aspectRatio: "0.5",
		maxWidth: "calc(80svh * 0.5)",
	});
	expect(videoBox({ height: 0, width: 0 }).aspectRatio).toBe(String(16 / 9));
	expect(isMovingPiece(video)).toBe(true);
	expect(isMovingPiece(picture(1))).toBe(false);
	expect(isMovingPiece(undefined)).toBe(false);
});

describe("MediaGallery", () => {
	test("draws every piece, a video by its still until it is in front", () => {
		const html = renderToStaticMarkup(
			<MediaGallery
				media={[video, embed, picture(1), picture(2)]}
				name="Acme"
			/>
		);
		expect(html.match(/aria-roledescription="slide"/g)?.length).toBe(4);
		expect(html).toContain('src="https://images.example.com/still.png"');
		expect(html).toContain('alt="Picture 1"');
		expect(html).toContain('aria-label="Show video 1"');
		expect(html).toContain('aria-label="Show picture 3"');
		expect(html).not.toContain("<iframe");
	});

	test("a single piece has no arrows and no dots", () => {
		const html = renderToStaticMarkup(
			<MediaGallery media={[picture(1)]} name="Acme" />
		);
		expect(html).not.toContain("Next slide");
		expect(html).not.toContain("data-step-player");
	});

	test("counts the pieces when there are too many for dots", () => {
		const html = renderToStaticMarkup(
			<MediaGallery media={pictures(DOTS_MAX + 1)} name="Acme" />
		);
		expect(html).toContain(`1 of ${DOTS_MAX + 1}`);
		expect(html).not.toContain("data-step-player");
	});

	test("shows its fallback when there is nothing to show", () => {
		expect(
			renderToStaticMarkup(
				<MediaGallery fallback={<p>Banner</p>} media={[]} name="Acme" />
			)
		).toBe("<p>Banner</p>");
	});
});
