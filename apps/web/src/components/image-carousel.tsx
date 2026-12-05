"use client";

import {
	CAROUSEL_SLIDE_SIZE,
	type CarouselImageProps,
	ImageCarousel as SharedImageCarousel,
} from "@updatenight/ui/components/image-carousel";
import Image from "next/image";
import { useState } from "react";

/** Detail pages show the carousel at most 896 px wide. */
const CAROUSEL_SIZES = "(max-width: 896px) 100vw, 896px";

/**
 * One carousel image through the optimizer. Some catalog screenshots are SVG
 * badges that the optimizer refuses; those fall back to the original URL.
 */
function SlideImage({ alt, first, src }: CarouselImageProps) {
	const [unoptimized, setUnoptimized] = useState(false);
	return (
		<Image
			alt={alt}
			className="h-auto w-full object-cover"
			height={CAROUSEL_SLIDE_SIZE.height}
			loading={first ? "eager" : "lazy"}
			onError={() => setUnoptimized(true)}
			sizes={CAROUSEL_SIZES}
			src={src}
			unoptimized={unoptimized}
			width={CAROUSEL_SLIDE_SIZE.width}
		/>
	);
}

/** The shared entry screenshot carousel with Next.js image optimization. */
export function ImageCarousel(props: {
	frameClassName?: string;
	images: string[];
	name: string;
	playerSurface?: string;
}) {
	return <SharedImageCarousel {...props} imageComponent={SlideImage} />;
}
