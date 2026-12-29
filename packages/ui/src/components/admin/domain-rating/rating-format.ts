import type { DomainRatingPoint } from "@updatenight/types/domain-rating";

const score = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

/** A score as the source gives it, with up to two decimals. */
export function formatScore(value: number): string {
	return score.format(value);
}

/**
 * The whole numbers the chart's scale runs between: close around the scores,
 * so a small step shows, and never past the ends of the source's scale.
 */
export function scoreAxis(
	history: readonly DomainRatingPoint[],
	scale: number
): [number, number] {
	const scores = history.map((point) => point.score);
	if (scores.length === 0) {
		return [0, scale];
	}
	const low = Math.floor(Math.min(...scores));
	const high = Math.ceil(Math.max(...scores));
	return low === high
		? [Math.max(0, low - 1), Math.min(scale, high + 1)]
		: [low, high];
}

/** The time of a day, so a day without a score keeps its place. */
export function dayTime(day: string): number {
	return Date.parse(`${day}T00:00:00.000Z`);
}

export function timeDay(time: number): string {
	return new Date(time).toISOString().slice(0, 10);
}

/** Up to `most` of the days, evenly picked, the first and the last included. */
export function dayTicks(
	history: readonly DomainRatingPoint[],
	most = 6
): number[] {
	const times = history.map((point) => dayTime(point.day));
	if (times.length <= most) {
		return times;
	}
	const step = (times.length - 1) / (most - 1);
	return Array.from(
		{ length: most },
		(_, index) => times[Math.round(index * step)] ?? 0
	);
}
