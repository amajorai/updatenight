/*
 * The download button and its text morph are adapted from beUI
 * (https://beui.dev/micro-interactions/download-button,
 * https://github.com/starc007/ui-components).
 *
 * MIT License
 *
 * Copyright (c) 2026 Saurabh Chauhan
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
"use client";

import { cn } from "@updatenight/ui/lib/utils";
import {
	AnimatePresence,
	animate,
	motion,
	useReducedMotion,
} from "motion/react";
import { useLayoutEffect, useRef, useState } from "react";
import { EASE_OUT, SPRING_LAYOUT, SPRING_SWAP } from "./ease";

interface Glyph {
	char: string;
	id: number;
}

interface Morph {
	/** For each new glyph, the kept neighbour it travels in with. */
	enterAnchor: Map<number, number>;
	/** Arrival order of new glyphs, left to right. */
	enterOrder: Map<number, number>;
	glyphs: Glyph[];
	/** For each leaving glyph, the kept neighbour it rides out with. */
	leaveAnchor: Map<number, number>;
	/** Departure order of leaving glyphs, last letter first. */
	leaveOrder: Map<number, number>;
	nextId: number;
	text: string;
}

// Letters arrive one at a time and spring up into place, with a small settle
// on each so the sequence reads as letters landing rather than a fade.
const SPRING_LETTER = {
	type: "spring",
	stiffness: 520,
	damping: 22,
	mass: 0.6,
} as const;
const STAGGER_IN = 0.035;
// Leaving letters go faster than new ones arrive, so the exit never holds up the entry.
const STAGGER_OUT = 0.02;
const RISE = 8;
const FADE_IN = { duration: 0.16, ease: EASE_OUT } as const;
const FADE_OUT = { duration: 0.12, ease: EASE_OUT } as const;

/** Index pairs (old, new) of the longest common subsequence of two lists. */
function lcsPairs(a: string[], b: string[]): [number, number][] {
	const cols = b.length + 1;
	const table = new Uint16Array((a.length + 1) * cols);
	for (let i = a.length - 1; i >= 0; i--) {
		for (let j = b.length - 1; j >= 0; j--) {
			table[i * cols + j] =
				a[i] === b[j]
					? table[(i + 1) * cols + j + 1] + 1
					: Math.max(table[(i + 1) * cols + j], table[i * cols + j + 1]);
		}
	}
	const pairs: [number, number][] = [];
	let i = 0;
	let j = 0;
	while (i < a.length && j < b.length) {
		if (a[i] === b[j]) {
			pairs.push([i, j]);
			i++;
			j++;
		} else if (table[(i + 1) * cols + j] >= table[i * cols + j + 1]) {
			i++;
		} else {
			j++;
		}
	}
	return pairs;
}

/** The nearest id in `ids` that is kept, searching one way first and then the other. */
function nearestKept(
	index: number,
	ids: number[],
	kept: Set<number>,
	forwardFirst: boolean
) {
	const scan = (step: number) => {
		for (let k = index + step; k >= 0 && k < ids.length; k += step) {
			if (kept.has(ids[k])) {
				return ids[k];
			}
		}
		return;
	};
	return forwardFirst ? (scan(1) ?? scan(-1)) : (scan(-1) ?? scan(1));
}

function firstMorph(text: string): Morph {
	const glyphs = Array.from(text, (char, id) => ({ id, char }));
	return {
		text,
		glyphs,
		nextId: glyphs.length,
		enterAnchor: new Map(),
		leaveAnchor: new Map(),
		enterOrder: new Map(),
		leaveOrder: new Map(),
	};
}

/** For each glyph that is not kept, its nearest kept neighbour. */
function anchorsOf(ids: number[], kept: Set<number>, forwardFirst: boolean) {
	const anchors = new Map<number, number>();
	for (const [index, id] of ids.entries()) {
		if (kept.has(id)) {
			continue;
		}
		const anchor = nearestKept(index, ids, kept, forwardFirst);
		if (anchor !== undefined) {
			anchors.set(id, anchor);
		}
	}
	return anchors;
}

/**
 * Pairs the old glyphs with the new string by their longest common
 * subsequence: paired glyphs keep their id (and their element), the rest
 * leave or arrive, each tied to the nearest glyph that stays.
 */
function nextMorph(previous: Morph, text: string): Morph {
	const chars = Array.from(text);
	const pairs = lcsPairs(
		previous.glyphs.map((glyph) => glyph.char),
		chars
	);
	const reuse = new Map(pairs.map(([o, n]) => [n, previous.glyphs[o].id]));
	let nextId = previous.nextId;
	const glyphs = chars.map((char, index) => {
		const reused = reuse.get(index);
		if (reused !== undefined) {
			return { id: reused, char };
		}
		nextId++;
		return { id: nextId - 1, char };
	});

	const kept = new Set(reuse.values());
	const oldIds = previous.glyphs.map((glyph) => glyph.id);
	const newIds = glyphs.map((glyph) => glyph.id);
	const enterOrder = new Map(
		newIds.filter((id) => !kept.has(id)).map((id, order) => [id, order])
	);
	const leaveOrder = new Map(
		oldIds
			.filter((id) => !kept.has(id))
			.reverse()
			.map((id, order) => [id, order])
	);
	return {
		text,
		glyphs,
		nextId,
		enterAnchor: anchorsOf(newIds, kept, false),
		leaveAnchor: anchorsOf(oldIds, kept, true),
		enterOrder,
		leaveOrder,
	};
}

/** The x a glyph is drawn at right now, mid-slide included. */
function drawnX(el: HTMLElement) {
	const transform = getComputedStyle(el).transform;
	return transform && transform !== "none"
		? new DOMMatrixReadOnly(transform).m41
		: 0;
}

/** Each glyph's layout x inside the root, transforms excluded. */
function measureGlyphs(
	root: HTMLElement,
	glyphs: Glyph[],
	nodes: Map<number, HTMLSpanElement>
) {
	const origin = root.getBoundingClientRect().left;
	const positions = new Map<number, number>();
	for (const glyph of glyphs) {
		const el = nodes.get(glyph.id);
		if (el) {
			positions.set(
				glyph.id,
				el.getBoundingClientRect().left - origin - drawnX(el)
			);
		}
	}
	return positions;
}

/** Where a glyph that stays, or a new one, starts its slide from. */
function slideStart(
	el: HTMLElement,
	id: number,
	morph: Morph,
	before: Map<number, number>,
	travel: (id: number) => number
) {
	if (before.has(id)) {
		// Kept: jump back to where it is drawn, then spring to the new place.
		return drawnX(el) - travel(id);
	}
	// New: start where its anchor came from and travel in with it.
	const anchor = morph.enterAnchor.get(id);
	return anchor === undefined ? 0 : -travel(anchor);
}

/** Slides every glyph from its old place to its new one. */
function slideGlyphs(
	morph: Morph,
	before: Map<number, number>,
	next: Map<number, number>,
	nodes: Map<number, HTMLSpanElement>
) {
	const travel = (id: number) => {
		const from = before.get(id);
		const to = next.get(id);
		return from === undefined || to === undefined ? 0 : to - from;
	};
	for (const glyph of morph.glyphs) {
		const el = nodes.get(glyph.id);
		const from = el ? slideStart(el, glyph.id, morph, before, travel) : 0;
		if (el && Math.abs(from) > 0.5) {
			animate(el, { x: [from, 0] }, SPRING_LAYOUT);
		}
	}
	// Leaving: popLayout has pinned them where they were; ride the anchor out.
	for (const [id, anchor] of morph.leaveAnchor) {
		const el = nodes.get(id);
		const shift = travel(anchor);
		if (el && Math.abs(shift) > 0.5) {
			animate(el, { x: drawnX(el) + shift }, SPRING_LAYOUT);
		}
	}
}

/**
 * Morphs one string into another. Letters the two strings share glide on a
 * spring to their new place; letters that leave ride out with their nearest
 * neighbour that stays while they fade; new letters grow in from where theirs
 * came from; the box springs to the new width. With reduced motion the text
 * simply swaps.
 */
export function TextMorph({
	children: text,
	className,
}: {
	/** The text to show. Changing it morphs from the previous string. */
	children: string;
	className?: string;
}) {
	const reduce = Boolean(useReducedMotion());
	const [morph, setMorph] = useState(() => firstMorph(text));
	// Derive the next morph during render, so the new glyphs and their ids
	// land in the same commit as the text.
	let current = morph;
	if (morph.text !== text) {
		current = nextMorph(morph, text);
		setMorph(current);
	}

	const rootRef = useRef<HTMLSpanElement>(null);
	const nodes = useRef(new Map<number, HTMLSpanElement>());
	// Each glyph's layout x inside the root from the last commit, transforms excluded.
	const layout = useRef(new Map<number, number>());
	const [width, setWidth] = useState<number>();

	useLayoutEffect(() => {
		const root = rootRef.current;
		if (!root) {
			return;
		}
		const next = measureGlyphs(root, current.glyphs, nodes.current);
		const before = layout.current;
		layout.current = next;
		setWidth(root.offsetWidth);
		if (!reduce && before.size > 0) {
			slideGlyphs(current, before, next, nodes.current);
		}
	}, [current, reduce]);

	return (
		<motion.span
			animate={width === undefined ? undefined : { width }}
			className={cn("inline-block whitespace-pre", className)}
			initial={false}
			transition={reduce ? { duration: 0 } : SPRING_SWAP}
		>
			<span className="sr-only">{text}</span>
			<span
				aria-hidden="true"
				className="relative inline-flex whitespace-pre"
				ref={rootRef}
			>
				{/* `custom` hands the latest morph to leaving letters too, so each
				    one knows its place in the departure order. */}
				<AnimatePresence custom={current} initial={false} mode="popLayout">
					{current.glyphs.map((glyph) => (
						<motion.span
							animate="shown"
							className="inline-block"
							custom={current}
							exit="gone"
							initial="enter"
							key={glyph.id}
							ref={(node: HTMLSpanElement | null) => {
								if (node) {
									nodes.current.set(glyph.id, node);
								} else {
									nodes.current.delete(glyph.id);
								}
							}}
							variants={{
								// Each new letter springs up from just below, on its own beat.
								enter: { opacity: 0, y: reduce ? 0 : RISE },
								shown: (step: Morph) => {
									const delay = reduce
										? 0
										: (step.enterOrder.get(glyph.id) ?? 0) * STAGGER_IN;
									return {
										opacity: 1,
										y: 0,
										transition: {
											y: { ...SPRING_LETTER, delay },
											opacity: { ...FADE_IN, delay },
										},
									};
								},
								// Leaving letters drop back down the way new ones rise, last letter first.
								gone: (step: Morph) => {
									const delay = reduce
										? 0
										: (step.leaveOrder.get(glyph.id) ?? 0) * STAGGER_OUT;
									return {
										opacity: 0,
										y: reduce ? 0 : RISE,
										transition: {
											y: { ...SPRING_LETTER, delay },
											opacity: { ...FADE_OUT, delay },
										},
									};
								},
							}}
						>
							{glyph.char}
						</motion.span>
					))}
				</AnimatePresence>
			</span>
		</motion.span>
	);
}
