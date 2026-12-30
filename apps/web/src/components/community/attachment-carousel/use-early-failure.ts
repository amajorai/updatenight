import { useCallback, useRef } from "react";

/** Whether a picture has already failed to load. */
export function hasFailed(
	img: Pick<HTMLImageElement, "complete" | "currentSrc" | "naturalWidth">
): boolean {
	return img.complete && img.currentSrc !== "" && img.naturalWidth === 0;
}

/**
 * A picture in the page the server sent can fail before React wakes up, and
 * then no error event is left to hear. This gives a ref callback that looks
 * once, when the picture mounts, and calls `onFailed` if that happened.
 */
export function useEarlyFailure(onFailed: () => void) {
	const latest = useRef(onFailed);
	latest.current = onFailed;
	const checked = useRef<HTMLImageElement | null>(null);
	return useCallback((img: HTMLImageElement | null) => {
		if (!img || checked.current === img) {
			return;
		}
		checked.current = img;
		if (hasFailed(img)) {
			latest.current();
		}
	}, []);
}
