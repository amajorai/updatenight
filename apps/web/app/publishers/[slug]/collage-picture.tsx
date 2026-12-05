"use client";

import Image from "next/image";
import { useState } from "react";

/**
 * One picture of the collage banner. A picture that fails to load (a host
 * that answers 429, a dead link) leaves the tile's quiet fill, never the
 * browser's broken picture icon.
 */
export function CollagePicture({ src }: { src: string }) {
	const [failed, setFailed] = useState(false);
	if (failed) {
		return null;
	}
	return (
		<Image
			alt=""
			className="object-cover"
			fill
			onError={() => setFailed(true)}
			sizes="(min-width: 640px) 200px, 140px"
			src={src}
		/>
	);
}
