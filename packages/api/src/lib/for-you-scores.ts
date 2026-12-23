/**
 * How popular and how fresh a card is, each from 0 to 1. For you and
 * Trending both rank with these.
 */

/** 0 to 1 from GitHub stars: 10 is 0.2, 1,000 is 0.6, 100,000 is 1. */
export function starsPopularity(stars: unknown) {
	const count = typeof stars === "number" && stars > 0 ? stars : 0;
	return Math.min(1, Math.log10(count + 1) / 5);
}

/** 0 to 1 from likes and replies of a post. */
export function postPopularity(likes: number, replies: number) {
	return Math.min(1, Math.log2(1 + likes + 2 * replies) / 6);
}

/** 1 when new, halving every `halfLifeHours`. */
export function freshness(date: unknown, now: Date, halfLifeHours: number) {
	const time = date instanceof Date ? date.getTime() : Date.parse(String(date));
	if (Number.isNaN(time)) {
		return 0;
	}
	const hours = Math.max(0, (now.getTime() - time) / 3_600_000);
	return 0.5 ** (hours / halfLifeHours);
}
