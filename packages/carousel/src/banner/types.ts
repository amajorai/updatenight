import type { ImageData } from "../types";

/** The logo of a tool. A tool without one gets no tile. */
export interface BannerTile {
	/** It fills its corners itself and is drawn without paper around it. */
	full?: boolean;
	logo: ImageData;
	name: string;
}

/** What the banner of one newsletter issue shows. */
export interface BannerInput {
	/** The day of the issue, ready to show: "2 January 2027". */
	date: string;
	/** The story on top of the issue. */
	headline: string;
	/** "Weekly digest" or "Daily digest". */
	label: string;
	/** Data URLs, the headline's own picture first: that one is the large one. */
	pictures: ImageData[];
	/** The same words always draw the same picture: the issue and its take. */
	seed: string;
	/** Which try this is: a new one gets another colour and another order. */
	take: number;
	/** One logo alone is not shown: it would look like the maker of all. */
	tiles: BannerTile[];
	/** The number of the week or the day, so neighbours never look alike. */
	turn: number;
}

/** The size of a banner: the one every share picture of the site has. */
export const BANNER_SIZE = { height: 630, width: 1200 } as const;
