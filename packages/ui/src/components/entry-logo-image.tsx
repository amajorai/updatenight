"use client";

import { type ReactNode, useState } from "react";

/**
 * The picture of a logo tile. When the file fails to load (a dead avatar URL,
 * a favicon that is not an image), the tile shows its fallback instead of a
 * broken image.
 */
export function EntryLogoImage({
	className,
	fallback,
	src,
}: {
	className: string;
	fallback: ReactNode;
	src: string;
}) {
	const [failedSrc, setFailedSrc] = useState<string | null>(null);
	if (failedSrc === src) {
		return fallback;
	}
	return (
		<img
			alt=""
			aria-hidden="true"
			className={className}
			height={36}
			loading="lazy"
			onError={() => setFailedSrc(src)}
			// A server-rendered image can fail before hydration, when onError
			// is not attached yet: a finished load with no pixels is that.
			ref={(img) => {
				if (img?.complete && img.naturalWidth === 0) {
					setFailedSrc(src);
				}
			}}
			src={src}
			width={36}
		/>
	);
}
