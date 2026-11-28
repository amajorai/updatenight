import { ImageResponse } from "@takumi-rs/image-response";
import { isNotFoundError } from "@/src/lib/api-error";
import { publicFetch } from "@/src/lib/public-api";
import { OgTemplate } from "./og-template";

export const OG_SIZE = { width: 1200, height: 630 } as const;

/** How long a rendered entry card may be served before it is rebuilt. */
export const OG_REVALIDATE_SECONDS = 86_400;

/**
 * Render a share card as PNG: some unfurlers (older Slack, several
 * messengers) do not show WebP.
 */
export function renderOgImage(props: {
	kind?: string;
	subtitle?: string;
	title: string;
}) {
	return new ImageResponse(<OgTemplate {...props} />, {
		...OG_SIZE,
		format: "png",
	});
}

/**
 * Load the public fields of one entry without the visitor's cookies, so the
 * image is the same for everyone and can be cached. Null when the entry does
 * not exist.
 */
export async function fetchOgEntry(
	apiPath: string
): Promise<{ kind: string; name: string; tagline?: string } | null> {
	try {
		return await publicFetch(apiPath, { revalidate: OG_REVALIDATE_SECONDS });
	} catch (error) {
		if (isNotFoundError(error)) {
			return null;
		}
		throw error;
	}
}
