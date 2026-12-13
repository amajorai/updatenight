import type { NewsMedia } from "@updatenight/types/news";
import { NEWS_CATEGORY_LABELS } from "@/src/lib/news";

/** The public fields of a news story that its share card reads. */
export interface OgNewsStory {
	category?: string;
	image?: string;
	media?: NewsMedia[];
	outlet?: { name?: string } | null;
	postedAt?: string;
	sourceName: string;
	title: string;
}

/** What the news card shows, worked out from the story alone. */
export interface OgNewsFields {
	category?: string;
	/** For example "29 Nov 2026". */
	date?: string;
	/** The picture to fetch for the card, if the story has one. */
	imageUrl?: string;
	source: string;
	title: string;
}

const DATE = new Intl.DateTimeFormat("en-GB", {
	day: "numeric",
	month: "short",
	timeZone: "UTC",
	year: "numeric",
});

/** The story's first picture: an image, else a video's still, else the older single image. */
function firstPicture(story: OgNewsStory): string | undefined {
	for (const item of story.media ?? []) {
		if (item.kind === "image" && item.url) {
			return item.url;
		}
		if (item.poster) {
			return item.poster;
		}
	}
	return story.image || undefined;
}

export function newsCardFields(story: OgNewsStory): OgNewsFields {
	const posted = story.postedAt ? new Date(story.postedAt) : null;
	const category =
		story.category && story.category !== "other"
			? NEWS_CATEGORY_LABELS[story.category]
			: undefined;
	return {
		category,
		date:
			posted && !Number.isNaN(posted.getTime())
				? DATE.format(posted)
				: undefined,
		imageUrl: firstPicture(story),
		source: story.outlet?.name || story.sourceName,
		title: story.title,
	};
}
