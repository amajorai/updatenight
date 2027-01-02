"use client";

import {
	Carousel,
	type CarouselApi,
	CarouselContent,
	CarouselItem,
	CarouselNext,
	CarouselPrevious,
} from "@updatenight/ui/components/carousel";
import { StepPlayer } from "@updatenight/ui/components/step-player";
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
	/** Wraps the pictures (not the player), e.g. a ring and a shadow. */
	frameClassName?: string;
	/** Draws one slide; a plain img by default (apps/web passes next/image). */
	imageComponent?: ComponentType<CarouselImageProps>;
	images: string[];
	name: string;
	/** The player's pill colour, when the carousel sits on a grey frame. */
	playerSurface?: string;
}

/**
 * The screenshots on an entry page: one image, or a carousel with arrows on
 * hover and a step player under it that moves on every 5 seconds. Each slide keeps
 * its own height and the carousel resizes to the one on show. Repeated URLs
 * are shown once.
 */
export function ImageCarousel({
	frameClassName,
	imageComponent: SlideImage = PlainCarouselImage,
	images,
	name,
	playerSurface,
}: ImageCarouselProps) {
	const uniqueImages = uniqueImageUrls(images);
	const [api, setApi] = useState<CarouselApi>();
	const [current, setCurrent] = useState(0);

	useEffect(() => {
		if (!api) {
			return;
		}
		const follow = () => setCurrent(api.selectedScrollSnap());
		follow();
		api.on("select", follow);
		// A slide can go away while the page is open (its picture failed).
		api.on("reInit", follow);
	}, [api]);

	// The row takes the height of the slide on show, not the tallest one, and
	// eases to the next slide's height when it changes (or its image loads).
	const slideRefs = useRef<(HTMLDivElement | null)[]>([]);
	const [height, setHeight] = useState<number>();
	const currentSrc = uniqueImages[current];
	useEffect(() => {
		const slide = currentSrc ? slideRefs.current[current] : null;
		if (!slide) {
			return;
		}
		const measure = () => {
			// A page that is still arriving is hidden, and a hidden slide has no
			// height: taking that would shut the row and ease it open again.
			if (slide.offsetHeight > 0) {
				setHeight(slide.offsetHeight);
			}
		};
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(slide);
		return () => observer.disconnect();
	}, [current, currentSrc]);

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

	const [onlyImage] = uniqueImages;
	if (onlyImage === undefined) {
		return null;
	}

	if (uniqueImages.length === 1) {
		return (
			<div className={frameClassName}>
				<div className="overflow-hidden rounded-lg">
					<SlideImage alt={name} first src={onlyImage} />
				</div>
			</div>
		);
	}

	return (
		<div className="group/carousel" ref={rootRef}>
			<Carousel className={frameClassName} setApi={setApi}>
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
			<StepPlayer
				className="mt-4"
				count={uniqueImages.length}
				index={current}
				labelFor={(i) => `Show image ${i + 1}`}
				onIndexChange={(i) => api?.scrollTo(i)}
				pace={5}
				paused={!onScreen}
				surface={playerSurface}
			/>
		</div>
	);
}
