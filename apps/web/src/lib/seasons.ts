/**
 * Festive particles that fall through the header on special dates, ported
 * from the Backstage app's title bar (amajorai/backstage, snow-flakes.tsx).
 */

export type SeasonId =
	| "christmas"
	| "cny"
	| "easter"
	| "halloween"
	| "new_year"
	| "st_patrick"
	| "valentine";

export interface Season {
	/** One character, or a list that each particle picks from. */
	emoji: string | readonly string[];
	id: SeasonId;
	isActive: (date: Date) => boolean;
	label: string;
	maxSize: number;
	minSize: number;
	/** Plain characters such as snow take the theme's flake colour. */
	tinted?: boolean;
}

const DECEMBER = 11;
const JANUARY = 0;
const FEBRUARY = 1;
const MARCH = 2;
const APRIL = 3;
const OCTOBER = 9;

/** In the order they are checked: the first match wins. */
export const SEASONS: readonly Season[] = [
	{
		id: "new_year",
		label: "New Year's",
		emoji: ["🥳", "🍾", "🎉", "🎊", "🪅"],
		minSize: 8,
		maxSize: 18,
		isActive: (d) =>
			(d.getMonth() === DECEMBER && d.getDate() === 31) ||
			(d.getMonth() === JANUARY && d.getDate() <= 2),
	},
	{
		id: "cny",
		label: "Chinese New Year",
		emoji: "🧧",
		minSize: 8,
		maxSize: 18,
		// 14 February belongs to Valentine's Day.
		isActive: (d) =>
			(d.getMonth() === JANUARY && d.getDate() >= 20) ||
			(d.getMonth() === FEBRUARY && d.getDate() <= 18 && d.getDate() !== 14),
	},
	{
		id: "valentine",
		label: "Valentine's Day",
		emoji: "❤️",
		minSize: 8,
		maxSize: 18,
		isActive: (d) => d.getMonth() === FEBRUARY && d.getDate() === 14,
	},
	{
		id: "st_patrick",
		label: "St. Patrick's Day",
		emoji: "🍀",
		minSize: 8,
		maxSize: 18,
		isActive: (d) => d.getMonth() === MARCH && d.getDate() === 17,
	},
	{
		id: "easter",
		label: "Easter",
		emoji: "🐰",
		minSize: 8,
		maxSize: 18,
		isActive: (d) =>
			(d.getMonth() === MARCH && d.getDate() >= 15) ||
			(d.getMonth() === APRIL && d.getDate() <= 25),
	},
	{
		id: "halloween",
		label: "Halloween",
		emoji: "🎃",
		minSize: 8,
		maxSize: 18,
		isActive: (d) => d.getMonth() === OCTOBER,
	},
	{
		id: "christmas",
		label: "Christmas",
		emoji: "*",
		tinted: true,
		minSize: 6,
		maxSize: 26,
		isActive: (d) => d.getMonth() === DECEMBER,
	},
];

export function currentSeason(date = new Date()): Season | null {
	return SEASONS.find((season) => season.isActive(date)) ?? null;
}

export function seasonById(id: string | null | undefined): Season | null {
	return SEASONS.find((season) => season.id === id) ?? null;
}
