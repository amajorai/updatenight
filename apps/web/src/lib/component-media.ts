import type { ComponentPreview } from "@updatenight/types";
import { isSafeComponentMediaUrl } from "@updatenight/types";

// Social share cards: a title on a plain background, not a picture of the
// component. A component shows its name instead of one of these.
const SHARE_CARD_URL =
	/\/(api\/)?og(\/|\?|-|\.|$)|opengraph|docs-og|og-image|_mintlify\/api\/og|\/\/og\.|\/share\//i;

/** The URL when it is safe to show and is a real picture, not a share card. */
export function componentMediaUrl(
	value: string | undefined
): string | undefined {
	if (!(value && isSafeComponentMediaUrl(value))) {
		return;
	}
	if (SHARE_CARD_URL.test(value)) {
		return;
	}
	return value;
}

/** True when the component has a live demo, a video or a real picture. */
export function hasComponentPicture(
	preview: ComponentPreview | undefined,
	fallbackImage?: string
): boolean {
	if (preview?.type === "demo") {
		return true;
	}
	const url = preview?.type ? preview.url : undefined;
	return Boolean(componentMediaUrl(url) ?? componentMediaUrl(fallbackImage));
}
