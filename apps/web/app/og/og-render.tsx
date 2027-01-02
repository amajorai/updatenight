import { ImageResponse } from "@takumi-rs/image-response";
import { BRICOLAGE_GROTESQUE_WOFF2 } from "@updatenight/carousel/night/bricolage";
import { OG_SIZE } from "@updatenight/carousel/night/theme";
import type { ReactElement } from "react";
import { cjkFonts } from "./og-cjk";

const FONTS = [
	{
		name: "Bricolage Grotesque",
		data: Buffer.from(BRICOLAGE_GROTESQUE_WOFF2, "base64"),
	},
];

/** The longest a card waits for its emoji. */
const EMOJI_WAIT_MS = 1500;

/**
 * Render one of the templates in ./og-templates as a PNG: some unfurlers
 * (older Slack, several messengers) do not show WebP.
 */
export function renderOg(card: ReactElement, init?: ResponseInit) {
	return new ImageResponse(card, {
		...OG_SIZE,
		format: "png",
		fonts: [...FONTS, ...cjkFonts(card)],
		// Each emoji is a picture from another host. One that is missing or slow
		// is left out, so it never costs the whole card.
		resourcesOptions: { throwOnError: false, timeout: EMOJI_WAIT_MS },
		...init,
	});
}
