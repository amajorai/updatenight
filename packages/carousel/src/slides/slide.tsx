import type { Slide, SlidePlace } from "../types";
import { End } from "./end";
import { News } from "./news";
import { Tool } from "./tool";

/** One slide of any type, drawn for its place in the carousel. */
export function SlideView({
	place,
	slide,
}: {
	place: SlidePlace;
	slide: Slide;
}) {
	switch (slide.type) {
		case "tool":
			return <Tool place={place} slide={slide} />;
		case "news":
			return <News place={place} slide={slide} />;
		default:
			return <End place={place} slide={slide} />;
	}
}
