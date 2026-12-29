import type {
	InsightCompare,
	InsightMetric,
	InsightPoint,
} from "@updatenight/types";

/**
 * The arithmetic of insights: a number against the usual one, and totals
 * over time. Nothing here knows about posts, so a profile's insights can use
 * it too.
 */

/** Fewer earlier ones than this make no usual one. */
export const MIN_TYPICAL = 3;
/** A chart has about this many points at most. */
const MAX_POINTS = 48;
/** A small number is not higher or lower for a difference of one. */
const MIN_DIFFERENCE = 2;
const HOUR_MS = 3_600_000;

/** The middle of the values, null when there are none. */
export function median(values: number[]): number | null {
	if (values.length === 0) {
		return null;
	}
	const sorted = [...values].sort((a, b) => a - b);
	const middle = Math.floor(sorted.length / 2);
	const upper = sorted[middle] ?? 0;
	return sorted.length % 2 ? upper : ((sorted[middle - 1] ?? 0) + upper) / 2;
}

/** The usual value: the median, once there are enough to call it usual. */
export function typicalOf(values: number[]): number | null {
	return values.length >= MIN_TYPICAL ? median(values) : null;
}

/** Over a fifth away from the usual value is higher or lower. */
export function compareToTypical(
	value: number,
	typical: number | null
): InsightCompare | null {
	if (typical === null) {
		return null;
	}
	if (Math.abs(value - typical) < MIN_DIFFERENCE) {
		return "typical";
	}
	if (value > typical * 1.2) {
		return "higher";
	}
	return value < typical * 0.8 ? "lower" : "typical";
}

/** A number with the usual one of the earlier values. */
export function metricOf(value: number, earlier: number[]): InsightMetric {
	const typical = typicalOf(earlier);
	return { compare: compareToTypical(value, typical), typical, value };
}

/** How the time since the start is cut into points. */
export function chartSpan(ageMs: number): {
	bucketHours: number;
	buckets: number;
	hours: number;
} {
	const hours = Math.max(1, Math.ceil(ageMs / HOUR_MS));
	const bucketHours = Math.max(1, Math.ceil(hours / MAX_POINTS));
	return { bucketHours, buckets: Math.ceil(hours / bucketHours), hours };
}

/** The total at the start and after each bucket. */
function totals(perBucket: Map<number, number>, buckets: number): number[] {
	const result = [0];
	let sum = 0;
	for (let bucket = 0; bucket < buckets; bucket += 1) {
		sum += perBucket.get(bucket) ?? 0;
		result.push(sum);
	}
	return result;
}

/**
 * The total so far at each point since the start, next to the usual total at
 * the same age. Every earlier one must be at least as old as this one.
 */
export function totalsOverTime({
	ageMs,
	countedFromMs = 0,
	earlier,
	own,
}: {
	ageMs: number;
	/** The age at which counting began; the time before it stays open. */
	countedFromMs?: number;
	/** The counts per bucket of each earlier one. */
	earlier: Map<number, number>[];
	own: Map<number, number>;
}): InsightPoint[] {
	const { bucketHours, buckets, hours } = chartSpan(ageMs);
	const mine = totals(own, buckets);
	const others = earlier.map((counts) => totals(counts, buckets));
	return mine.map((total, index) => {
		const hour = Math.min(index * bucketHours, hours);
		return {
			hour,
			post: hour * HOUR_MS < countedFromMs ? null : total,
			typical: typicalOf(others.map((list) => list[index] ?? 0)),
		};
	});
}
