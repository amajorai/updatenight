import { candidateKey, type OnboardingCandidate } from "@/src/lib/self-library";

/** Calm 3x4 grid on desktop (2x6 on phones); server sends extra items for swaps. */
export const GRID_TILES = 12;

/**
 * The tiles of a step: the first ones of the pool, each removed tile replaced
 * in its own place by the next one that waits, so nothing jumps around. A tile
 * whose logo did not load gives its place away too, but only to a tile that
 * waits: where every logo is blocked, the step still has something to pick.
 */
export function gridSlots(
	pool: OnboardingCandidate[],
	dropped: ReadonlySet<string>,
	broken: ReadonlySet<string>
): OnboardingCandidate[] {
	const waiting = pool.slice(GRID_TILES).filter((item) => {
		const key = candidateKey(item);
		return !(dropped.has(key) || broken.has(key));
	});
	const slots: OnboardingCandidate[] = [];
	for (const item of pool.slice(0, GRID_TILES)) {
		const key = candidateKey(item);
		const removed = dropped.has(key);
		if (!(removed || broken.has(key))) {
			slots.push(item);
			continue;
		}
		const next = waiting.shift();
		if (next) {
			slots.push(next);
		} else if (!removed) {
			slots.push(item);
		}
	}
	return slots;
}
