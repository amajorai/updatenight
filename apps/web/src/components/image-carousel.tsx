"use client";

import {
	CAROUSEL_SLIDE_SIZE,
	type CarouselImageProps,
	ImageCarousel as SharedImageCarousel,
} from "@updatenight/ui/components/image-carousel";
import { uniqueImageUrls } from "@updatenight/ui/lib/image-carousel";
import Image from "next/image";
import { createContext, useContext, useMemo, useState } from "react";
import {
	MediaLightbox,
	useViewerHandle,
	type ViewerHandle,
	ViewerTrigger,
} from "@/src/components/media-lightbox/media-lightbox";
import { screenshotItems } from "@/src/components/media-lightbox/viewer-items";

/** Detail pages show the carousel at most 896 px wide. */
const CAROUSEL_SIZES = "(max-width: 896px) 100vw, 896px";

interface Size {
	height: number;
	width: number;
}

/** What a slide needs to open the viewer: its handle, and where to say how big its picture is. */
interface ViewerLink {
	handle: ViewerHandle;
	onSize: (src: string, size: Size) => void;
}

const ViewerContext = createContext<ViewerLink | null>(null);

/**
 * One carousel image through the optimizer. Some catalog screenshots are SVG
 * badges that the optimizer refuses; those fall back to the original URL.
 * A click opens it in the viewer, which grows out of this picture.
 */
function SlideImage({ alt, first, src }: CarouselImageProps) {
	const [unoptimized, setUnoptimized] = useState(false);
	const link = useContext(ViewerContext);
	const picture = (imageRef?: (node: HTMLImageElement | null) => void) => (
		<Image
			alt={alt}
			className="h-auto w-full object-cover"
			height={CAROUSEL_SLIDE_SIZE.height}
			loading={first ? "eager" : "lazy"}
			onError={() => setUnoptimized(true)}
			onLoad={(event) => {
				const { naturalHeight, naturalWidth } = event.currentTarget;
				if (naturalHeight > 0 && naturalWidth > 0) {
					link?.onSize(src, { height: naturalHeight, width: naturalWidth });
				}
			}}
			ref={imageRef}
			sizes={CAROUSEL_SIZES}
			src={src}
			unoptimized={unoptimized}
			width={CAROUSEL_SLIDE_SIZE.width}
		/>
	);
	if (!link) {
		return picture();
	}
	return (
		<ViewerTrigger handle={link.handle} itemId={src}>
			{({ imageRef }) => picture(imageRef)}
		</ViewerTrigger>
	);
}

/**
 * The shared entry screenshot carousel with Next.js image optimization, and
 * the site's one viewer behind every screenshot.
 */
export function ImageCarousel(props: {
	frameClassName?: string;
	images: string[];
	name: string;
	playerSurface?: string;
}) {
	const handle = useViewerHandle();
	// The shape of each screenshot, learned as it loads, so the viewer lays
	// it out at its own proportions.
	const [sizes, setSizes] = useState<Readonly<Record<string, Size>>>({});
	const link = useMemo<ViewerLink>(
		() => ({
			handle,
			onSize: (src, size) =>
				setSizes((current) => {
					const known = current[src];
					return known?.width === size.width && known.height === size.height
						? current
						: { ...current, [src]: size };
				}),
		}),
		[handle]
	);
	const items = screenshotItems(
		uniqueImageUrls(props.images),
		props.name,
		sizes
	);
	return (
		<ViewerContext.Provider value={link}>
			<SharedImageCarousel {...props} imageComponent={SlideImage} />
			<MediaLightbox handle={handle} items={items} />
		</ViewerContext.Provider>
	);
}
