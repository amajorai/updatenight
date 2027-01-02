import { expect, test } from "bun:test";
import { ImageResponse } from "@takumi-rs/image-response";
import { OG_SIZE } from "@updatenight/carousel/night/theme";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { fakeFetch } from "@/src/testing/fake-fetch";
import {
	OgCollection,
	OgDeal,
	OgDocs,
	OgEntry,
	OgNews,
	OgProfile,
	OgReferral,
	OgSite,
} from "./og-templates";
import { OgStack } from "./og-templates-stack";

const { answer } = fakeFetch();

const LONG =
	"🚀 2.3x faster than MinIO for 4KB object payloads. An open-source, S3-compatible object storage system";

/** The styles of every text on a card that is cut at a number of lines. */
function cutTexts(node: ReactNode): { display?: string; lineClamp?: number }[] {
	if (Array.isArray(node)) {
		return node.flatMap(cutTexts);
	}
	if (!isValidElement(node)) {
		return [];
	}
	const { children, style } = node.props as {
		children?: ReactNode;
		style?: { display?: string; lineClamp?: number };
	};
	return [...(style?.lineClamp ? [style] : []), ...cutTexts(children)];
}

test("a cut text is a block on every card, so an emoji stays in its line", () => {
	const items = [{ id: "1", name: LONG }];
	const cards: [ReactElement, number][] = [
		[OgSite({ title: LONG, subtitle: LONG }), 2],
		[OgEntry({ kind: "tool", name: LONG, seed: "a", tagline: LONG }), 2],
		[OgNews({ date: "29 Nov 2026", seed: "a", source: LONG, title: LONG }), 2],
		[OgDocs({ description: LONG, seed: "a", title: LONG }), 2],
		[OgProfile({ line: LONG, name: LONG, role: "Maker", seed: "a" }), 2],
		[OgCollection({ entries: items, eyebrow: "Tools", title: LONG }), 1],
		[
			OgStack({
				count: "1 tool",
				items,
				owner: LONG,
				seed: "a",
				title: LONG,
			}),
			3,
		],
		[OgReferral({ offer: LONG }), 1],
		[
			OgDeal({ amount: "40%", campaign: "x", headline: LONG, merchant: LONG }),
			2,
		],
	];
	for (const [card, count] of cards) {
		const texts = cutTexts(card);
		expect(texts).toHaveLength(count);
		expect(texts.every((style) => style.display === "block")).toBe(true);
	}
});

test("the second line of a text with an emoji in front starts at the left", async () => {
	answer(
		() =>
			new Response(
				'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><rect width="9" height="9" fill="red"/></svg>',
				{ headers: { "content-type": "image/svg+xml" } }
			)
	);
	const card = (
		<OgEntry kind="tool" name="rustfs" seed="rustfs" tagline={LONG} />
	);
	const res = new ImageResponse(card, { ...OG_SIZE, format: "raw" });
	const pixels = new Uint8Array(await res.arrayBuffer());
	expect(pixels).toHaveLength(OG_SIZE.width * OG_SIZE.height * 4);
	// The place below the emoji: 30 wide, in the height of the second line.
	let light = 0;
	for (let y = 363; y < 388; y++) {
		for (let x = 74; x < 104; x++) {
			const at = (y * OG_SIZE.width + x) * 4;
			light += (pixels[at + 1] ?? 0) > 150 ? 1 : 0;
		}
	}
	expect(light).toBeGreaterThan(50);
});
