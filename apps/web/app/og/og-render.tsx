import { ImageResponse } from "@takumi-rs/image-response";
import type { ReactElement } from "react";
import { BRICOLAGE_GROTESQUE_WOFF2 } from "./og-fonts";
import { OG_SIZE } from "./og-theme";

const FONTS = [
	{
		name: "Bricolage Grotesque",
		data: Buffer.from(BRICOLAGE_GROTESQUE_WOFF2, "base64"),
	},
];

/**
 * Render one of the templates in ./og-templates as a PNG: some unfurlers
 * (older Slack, several messengers) do not show WebP.
 */
export function renderOg(card: ReactElement, init?: ResponseInit) {
	return new ImageResponse(card, {
		...OG_SIZE,
		format: "png",
		fonts: FONTS,
		...init,
	});
}
