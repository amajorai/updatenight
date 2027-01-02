// Which of the night skies a page gets. No picture is in this file, so the
// site's own pages can use it too.

/** How many skies there are: night/sky-pictures.ts and public/night-sky. */
export const SKY_COUNT = 5;

/** The height the horizon takes at the bottom of a 630 px high picture. */
export const HORIZON = 100;

const HASH_LIMIT = 2_147_483_647;

/** The same words (or number) always get the same sky, from 0 up. */
export function skyVersion(seed: number | string): number {
	if (typeof seed === "number") {
		return Math.abs(Math.trunc(seed)) % SKY_COUNT;
	}
	let hash = 7;
	for (const char of seed) {
		hash = (hash * 31 + (char.codePointAt(0) ?? 0)) % HASH_LIMIT;
	}
	return hash % SKY_COUNT;
}
