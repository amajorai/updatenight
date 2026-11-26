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
import { useEffect, useState } from "react";
import { uniqueImageUrls } from "@/src/lib/image-carousel";

interface ImageCarouselProps {
	images: string[];
	name: string;
}

export function ImageCarousel({ images, name }: ImageCarouselProps) {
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

	if (uniqueImages.length === 0) {
		return null;
	}

	if (uniqueImages.length === 1) {
		return (
			<div className="overflow-hidden rounded-lg">
				{/* biome-ignore lint/performance/noImgElement: dynamic URL, dimensions unknown */}
				{/* biome-ignore lint/correctness/useImageSize: dynamic URL, dimensions not known at build time */}
				<img alt={name} className="w-full object-cover" src={uniqueImages[0]} />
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
								{/* biome-ignore lint/performance/noImgElement: dynamic URL, dimensions unknown */}
								{/* biome-ignore lint/correctness/useImageSize: dynamic URL, dimensions not known at build time */}
								<img
									alt={`${name} screenshot ${i + 1}`}
									className="w-full object-cover"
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
