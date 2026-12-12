import sizes from "@/src/lib/brand-kit-files.json";
import { SITE_HOST } from "@/src/lib/site";

/**
 * What the brand kit page shows. The files live in public/brand-kit and are
 * made by the brand kit generator, which also writes brand-kit-files.json
 * (the byte size of every file, shown next to each download).
 */

export const BRAND_KIT_BASE = "/brand-kit";
export const BRAND_KIT_ZIP = "update-night-brand-kit.zip";

export const BRAND_COLOURS = {
	yellow: "#FFDF70",
	ink: "#181409",
	black: "#000000",
	white: "#FFFFFF",
} as const;

type FileName = keyof typeof sizes;

export function fileUrl(name: string): string {
	return `${BRAND_KIT_BASE}/${name}`;
}

/** The size of one kit file in bytes, undefined when it is not listed. */
export function fileBytes(name: string): number | undefined {
	return (sizes as Record<string, number>)[name] || undefined;
}

/** "1.6 MB", "24 KB": the size of one kit file, empty when it is not listed. */
export function fileSize(name: string): string {
	const bytes = fileBytes(name);
	if (!bytes) {
		return "";
	}
	if (bytes >= 1_000_000) {
		return `${(bytes / 1_000_000).toFixed(1)} MB`;
	}
	return `${Math.max(1, Math.round(bytes / 1000))} KB`;
}

export interface KitFormat {
	file: FileName;
	label: string;
}

export interface KitAsset {
	/** Fill behind the preview. */
	bg: string;
	formats: readonly KitFormat[];
	name: string;
	/** What the preview image shows. */
	preview: FileName;
}

const both = (base: string): readonly KitFormat[] => [
	{ label: "SVG", file: `${base}.svg` as FileName },
	{ label: "PNG", file: `${base}.png` as FileName },
];

export const MARKS: readonly KitAsset[] = [
	{
		name: "White",
		bg: BRAND_COLOURS.black,
		preview: "logo/update-night-mark-white.svg",
		formats: both("logo/update-night-mark-white"),
	},
	{
		name: "Ink",
		bg: BRAND_COLOURS.yellow,
		preview: "logo/update-night-mark-ink.svg",
		formats: both("logo/update-night-mark-ink"),
	},
	{
		name: "Yellow",
		bg: BRAND_COLOURS.ink,
		preview: "logo/update-night-mark-yellow.svg",
		formats: both("logo/update-night-mark-yellow"),
	},
	{
		name: "Black",
		bg: "#F2EFE7",
		preview: "logo/update-night-mark-black.svg",
		formats: both("logo/update-night-mark-black"),
	},
];

export const ICONS: readonly KitAsset[] = [
	{
		name: "Icon, yellow",
		bg: "transparent",
		preview: "icon/update-night-icon-yellow.svg",
		formats: both("icon/update-night-icon-yellow"),
	},
	{
		name: "Icon, ink",
		bg: "transparent",
		preview: "icon/update-night-icon-ink.svg",
		formats: both("icon/update-night-icon-ink"),
	},
	{
		name: "Icon, black",
		bg: "transparent",
		preview: "icon/update-night-icon-black.svg",
		formats: both("icon/update-night-icon-black"),
	},
	{
		name: "Badge, yellow",
		bg: "transparent",
		preview: "icon/update-night-badge-yellow.svg",
		formats: both("icon/update-night-badge-yellow"),
	},
	{
		name: "Badge, black",
		bg: "transparent",
		preview: "icon/update-night-badge-black.svg",
		formats: both("icon/update-night-badge-black"),
	},
];

export const LOCKUPS: readonly KitAsset[] = [
	{
		name: "White, for dark fills and pictures",
		bg: BRAND_COLOURS.black,
		preview: "lockup/update-night-lockup-white.png",
		formats: [{ label: "PNG", file: "lockup/update-night-lockup-white.png" }],
	},
	{
		name: "Ink, for yellow and light fills",
		bg: BRAND_COLOURS.yellow,
		preview: "lockup/update-night-lockup-ink.png",
		formats: [{ label: "PNG", file: "lockup/update-night-lockup-ink.png" }],
	},
	{
		name: "Yellow, for ink and night fills",
		bg: BRAND_COLOURS.ink,
		preview: "lockup/update-night-lockup-yellow.png",
		formats: [{ label: "PNG", file: "lockup/update-night-lockup-yellow.png" }],
	},
];

export const SWATCHES = [
	{
		name: "Yellow",
		hex: BRAND_COLOURS.yellow,
		rgb: "255 223 112",
		role: "The brand colour. Put ink on it, never white.",
		text: BRAND_COLOURS.ink,
	},
	{
		name: "Ink",
		hex: BRAND_COLOURS.ink,
		rgb: "24 20 9",
		role: "The mark and words on yellow, and dark fills.",
		text: BRAND_COLOURS.yellow,
	},
	{
		name: "Black",
		hex: BRAND_COLOURS.black,
		rgb: "0 0 0",
		role: "Night backgrounds.",
		text: BRAND_COLOURS.white,
	},
	{
		name: "White",
		hex: BRAND_COLOURS.white,
		rgb: "255 255 255",
		role: "Light backgrounds, and the mark on dark.",
		text: BRAND_COLOURS.ink,
	},
] as const;

export const DOS = [
	"Use the mark in one colour on a plain fill.",
	"Keep clear space around it as wide as the arrow's stem.",
	"Write the name as Update Night: two words, capital U and N.",
	`Link to ${SITE_HOST} when you can.`,
] as const;

export const DONTS = [
	"Stretch, rotate, outline or add shadows to the mark.",
	"Fill the mark with a gradient or put white on yellow.",
	"Set the name in another typeface next to the mark.",
	"Suggest that we made or endorse something we did not.",
] as const;
