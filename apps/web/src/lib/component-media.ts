import type { ComponentPreview } from "@updatenight/types";
import {
	COMPONENT_SHARE_CARD_URL,
	isSafeComponentMediaUrl,
} from "@updatenight/types";

/** The URL when it is safe to show and is a real picture, not a share card. */
export function componentMediaUrl(
	value: string | undefined
): string | undefined {
	if (!(value && isSafeComponentMediaUrl(value))) {
		return;
	}
	if (COMPONENT_SHARE_CARD_URL.test(value)) {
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
