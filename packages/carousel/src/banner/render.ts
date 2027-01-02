import { ImageResponse } from "@takumi-rs/image-response";
import { createElement } from "react";
import { fontsFor } from "../fonts";
import { BRICOLAGE_GROTESQUE_WOFF2 } from "../night/bricolage";
import { BANNER_SIZE, type BannerInput } from "./types";
import { BannerView } from "./view";

/** Every text of a banner in one string, to know which fonts it needs. */
function textOf(input: BannerInput): string {
	return [
		input.headline,
		input.label,
		input.date,
		...input.tiles.map((tile) => tile.name),
	].join(" ");
}

/**
 * Draws the banner of a newsletter issue as a PNG. Nothing is read from the
 * network: pictures come in as data URLs and any other address is not drawn.
 */
export async function renderBanner(input: BannerInput): Promise<Buffer> {
	const response = new ImageResponse(createElement(BannerView, input), {
		...BANNER_SIZE,
		emoji: "from-font",
		fonts: [
			{
				data: Buffer.from(BRICOLAGE_GROTESQUE_WOFF2, "base64"),
				name: "Bricolage Grotesque",
			},
			...(await fontsFor(textOf(input))),
		],
		format: "png",
	});
	return Buffer.from(await response.arrayBuffer());
}
