/* Adapted from React Bits MorphSlider by David Haz; see MORPH-SLIDER-LICENSE.md. */

export type MorphTransition = "melt" | "ripple" | "shear" | "swirl";

export interface MorphItem {
	caption?: string;
	fallbackImage?: string;
	id?: string;
	image: string;
}
