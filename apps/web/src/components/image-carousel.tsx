import {
	Carousel,
	CarouselContent,
	CarouselItem,
	CarouselNext,
	CarouselPrevious,
	type CarouselApi,
} from "@updatenight/ui/components/carousel";
import { Button } from "@updatenight/ui/components/button";
import { useEffect, useState } from "react";

interface ImageCarouselProps {
	images: string[];
	name: string;
}

export function ImageCarousel({ images, name }: ImageCarouselProps) {
	const [api, setApi] = useState<CarouselApi>();
	const [current, setCurrent] = useState(0);

	useEffect(() => {
		if (!api) return;
		setCurrent(api.selectedScrollSnap());
		api.on("select", () => setCurrent(api.selectedScrollSnap()));
	}, [api]);

	useEffect(() => {
		if (!api || images.length <= 1) return;
		const t = setInterval(() => {
			const next = (api.selectedScrollSnap() + 1) % images.length;
			api.scrollTo(next);
		}, 5000);
		return () => clearInterval(t);
	}, [api, images.length]);

	if (images.length === 0) return null;

	if (images.length === 1) {
		return (
			<div className="overflow-hidden rounded-lg">
				<img alt={name} className="w-full object-cover" src={images[0]} />
			</div>
		);
	}

	return (
		<div className="group/carousel">
			<Carousel setApi={setApi}>
				<CarouselContent>
					{images.map((src, i) => (
						<CarouselItem key={src}>
							<div className="overflow-hidden rounded-lg">
								<img
									alt={`${name} screenshot ${i + 1}`}
									className="w-full object-cover"
									src={src}
								/>
							</div>
						</CarouselItem>
					))}
				</CarouselContent>
				<CarouselPrevious className="-left-4 top-1/2 opacity-0 transition-opacity group-hover/carousel:opacity-100 disabled:!opacity-0" />
				<CarouselNext className="-right-4 top-1/2 opacity-0 transition-opacity group-hover/carousel:opacity-100 disabled:!opacity-0" />
			</Carousel>
			<div className="mt-3 flex justify-center gap-1.5">
				{images.map((_, i) => (
					<Button
						aria-label={`Go to image ${i + 1}`}
						variant="ghost"
						className={`h-1.5 rounded-full transition-all p-0 min-w-0 ${i === current ? "w-4 bg-foreground/60 hover:bg-foreground/60" : "w-1.5 bg-foreground/20 hover:bg-foreground/40"}`}
						key={`dot-${i}`}
						onClick={() => api?.scrollTo(i)}
					/>
				))}
			</div>
		</div>
	);
}
