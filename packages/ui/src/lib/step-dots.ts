/*
 * Where the dots of the step player stand (components/step-player.tsx), kept
 * apart from the component so it can be tested without a DOM.
 */

export const DOT = 8;
export const BAR = 36;

/** What a finger or a pointer can hit, the least the guidance asks for. */
export const DOT_TARGET = 24;
/** A longer row at the full distance is wider than a small phone. */
export const ROOMY_DOTS_MAX = 8;
const ROOMY_GAP = DOT_TARGET - DOT;
const TIGHT_GAP = 8;

/**
 * The room between two dots. A dot looks 8 px and takes a press up to half
 * way to the next one, so with this room each one is 24 px wide to touch. A
 * row of more than ROOMY_DOTS_MAX stays tight to fit a phone; its carousel
 * turns with a swipe or its arrows too.
 */
export function dotGap(count: number): number {
	return count <= ROOMY_DOTS_MAX ? ROOMY_GAP : TIGHT_GAP;
}

/** Where each dot's two edges belong, for a given current step. */
export function dotLayout(count: number, at: number): [number, number][] {
	const gap = dotGap(count);
	const out: [number, number][] = [];
	let x = 0;
	for (let i = 0; i < count; i++) {
		const w = i === at ? BAR : DOT;
		out.push([x, x + w]);
		x += w + gap;
	}
	return out;
}
