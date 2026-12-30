"use client";

import { useState } from "react";

/**
 * Which of a tile's pictures did not load, so the tile can show the next one,
 * or a name, in place of the browser's broken picture. Spread `watch(src)` on
 * the `<img>`.
 */
export function useFailedPictures() {
	const [failed, setFailed] = useState<readonly string[]>([]);
	const fail = (src: string) =>
		setFailed((current) =>
			current.includes(src) ? current : [...current, src]
		);
	return {
		/** The address, unless its picture failed. */
		usable: (src: string | undefined) =>
			src && !failed.includes(src) ? src : undefined,
		watch: (src: string) => ({
			onError: () => fail(src),
			// A picture the server sent can fail before React listens: a finished
			// load with no pixels is that.
			ref: (img: HTMLImageElement | null) => {
				if (img?.complete && img.naturalWidth === 0) {
					fail(src);
				}
			},
			src,
		}),
	};
}
