"use client";

import { Button } from "@updatenight/ui/components/button";
import {
	Carousel,
	type CarouselApi,
	CarouselContent,
	CarouselItem,
	CarouselNext,
	CarouselPrevious,
} from "@updatenight/ui/components/carousel";
import { uniqueImageUrls } from "@updatenight/ui/lib/image-carousel";
import { type ComponentType, useEffect, useState } from "react";

/**
 * The size every slide image declares (16:9). CSS draws it full width with
 * auto height; the numbers give the browser the aspect ratio before load.
 */
export const CAROUSEL_SLIDE_SIZE = { width: 1280, height: 720 } as const;

/** One slide image. `first` is the slide shown on load (load it eagerly). */
export interface CarouselImageProps {
	alt: string;
	first: boolean;
	src: string;
}

function PlainCarouselImage({ alt, first, src }: CarouselImageProps) {
	return (
		<img
			alt={alt}
			className="h-auto w-full object-cover"
			height={CAROUSEL_SLIDE_SIZE.height}
			loading={first ? "eager" : "lazy"}
			src={src}
			width={CAROUSEL_SLIDE_SIZE.width}
		/>
	);
}

interface ImageCarouselProps {
	/** Draws one slide; a plain img by default (apps/web passes next/image). */
	imageComponent?: ComponentType<CarouselImageProps>;
	images: string[];
	name: string;
}

/**
 * The screenshots on an entry page: one image, or a carousel that moves on
 * every 5 seconds with arrows on hover and a dot per slide. Repeated URLs
 * are shown once.
 */
export function ImageCarousel({
	imageComponent: SlideImage = PlainCarouselImage,
	images,
	name,
}: ImageCarouselProps) {
	const uniqueImages = uniqueImageUrls(images);
	const [api, setApi] = useState<CarouselApi>();
	const [current, setCurrent] = useState(0);

	useEffect(() => {
		if (!api) {
			return;
		}
		setCurrent(api.selectedScrollSnap());
		api.on("select", () => setCurrent(api.selectedScrollSnap()));
	}, [api]);

	useEffect(() => {
		if (!api || uniqueImages.length <= 1) {
			return;
		}
		const t = setInterval(() => {
			const next = (api.selectedScrollSnap() + 1) % uniqueImages.length;
			api.scrollTo(next);
		}, 5000);
		return () => clearInterval(t);
	}, [api, uniqueImages.length]);

	const [onlyImage] = uniqueImages;
	if (onlyImage === undefined) {
		return null;
	}

	if (uniqueImages.length === 1) {
		return (
			<div className="overflow-hidden rounded-lg">
				<SlideImage alt={name} first src={onlyImage} />
			</div>
		);
	}

	return (
		<div className="group/carousel">
			<Carousel setApi={setApi}>
				<CarouselContent>
					{uniqueImages.map((src, i) => (
						<CarouselItem key={src}>
							<div className="overflow-hidden rounded-lg">
								<SlideImage
									alt={`${name} screenshot ${i + 1}`}
									first={i === 0}
									src={src}
								/>
							</div>
						</CarouselItem>
					))}
				</CarouselContent>
				<CarouselPrevious className="disabled:!opacity-0 top-1/2 -left-4 opacity-0 transition-opacity group-hover/carousel:opacity-100" />
				<CarouselNext className="disabled:!opacity-0 top-1/2 -right-4 opacity-0 transition-opacity group-hover/carousel:opacity-100" />
			</Carousel>
			<div className="mt-3 flex justify-center gap-1.5">
				{uniqueImages.map((src, i) => (
					<Button
						aria-label={`Go to image ${i + 1}`}
						className={`h-1.5 min-w-0 rounded-full p-0 transition-all ${i === current ? "w-4 bg-foreground/60 hover:bg-foreground/60" : "w-1.5 bg-foreground/20 hover:bg-foreground/40"}`}
						key={src}
						onClick={() => api?.scrollTo(i)}
						variant="ghost"
					/>
				))}
			</div>
		</div>
	);
}
