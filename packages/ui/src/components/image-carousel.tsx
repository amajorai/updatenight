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
import { type ComponentType, useEffect, useRef, useState } from "react";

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
 * every 5 seconds with arrows on hover and a dot per slide. Each slide keeps
 * its own height and the carousel resizes to the one on show. Repeated URLs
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

	// The row takes the height of the slide on show, not the tallest one, and
	// eases to the next slide's height when it changes (or its image loads).
	const slideRefs = useRef<(HTMLDivElement | null)[]>([]);
	const [height, setHeight] = useState<number>();
	useEffect(() => {
		const slide = slideRefs.current[current];
		if (!slide) {
			return;
		}
		const measure = () => setHeight(slide.offsetHeight);
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(slide);
		return () => observer.disconnect();
	}, [current]);

	// A slide change can change the height, which moves the page under the
	// carousel. So it only moves on by itself while most of it is on screen,
	// not while the reader is further down the page.
	const rootRef = useRef<HTMLDivElement>(null);
	const [onScreen, setOnScreen] = useState(true);
	useEffect(() => {
		const root = rootRef.current;
		if (!root) {
			return;
		}
		const observer = new IntersectionObserver(
			([entry]) => setOnScreen(entry?.isIntersecting ?? true),
			{ threshold: 0.5 }
		);
		observer.observe(root);
		return () => observer.disconnect();
	}, []);

	// Each slide gets its full 5 seconds: the wait starts again when the slide
	// changes, so picking one by hand is not followed by a jump right after.
	useEffect(() => {
		if (!(api && onScreen) || uniqueImages.length <= 1) {
			return;
		}
		const t = setTimeout(() => {
			api.scrollTo((current + 1) % uniqueImages.length);
		}, 5000);
		return () => clearTimeout(t);
	}, [api, current, onScreen, uniqueImages.length]);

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
		<div className="group/carousel" ref={rootRef}>
			<Carousel setApi={setApi}>
				<CarouselContent
					className="items-start transition-[height] duration-300 ease-out motion-reduce:transition-none"
					style={height === undefined ? undefined : { height }}
				>
					{uniqueImages.map((src, i) => (
						<CarouselItem
							// Only the slide on show gives the row its height, so the
							// row is right before the first measure too.
							className={i === current ? undefined : "h-0"}
							key={src}
						>
							<div
								className="overflow-hidden rounded-lg"
								ref={(node) => {
									slideRefs.current[i] = node;
								}}
							>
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
