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
import { AnimatePresence, motion, type Transition } from "motion/react";
import { EASE_IN, EASE_OUT, SPRING_PRESS } from "./ease";
import { TextMorph } from "./text-morph";

export type Phase = "idle" | "downloading" | "done";

export interface Dims {
	button: string;
	check: string;
	gap: string;
	height: number;
	icon: string;
}

// One stripe period, in px: the stripe layer slides this far per loop.
const STRIPE = 16;

const EXIT = { duration: 0.14, ease: EASE_OUT } as const;
export const FADE = { duration: 0.16, ease: EASE_OUT } as const;
// The check pops in a beat after the pill has folded.
const DRAW = { duration: 0.32, ease: EASE_OUT, delay: 0.22 } as const;
const POP = { ...SPRING_PRESS, delay: 0.18 } as const;
// While it works, an arrow keeps dropping into the tray.
const DROP: Transition = {
	duration: 0.9,
	ease: EASE_IN,
	repeat: Number.POSITIVE_INFINITY,
	times: [0, 0.6, 1],
};
// The stripes drift evenly; easing would make them pulse.
const DRIFT = {
	duration: 0.7,
	ease: "linear",
	repeat: Number.POSITIVE_INFINITY,
} as const;
export const INSTANT = { duration: 0 } as const;

function TrayIcon({
	className,
	dropping,
}: {
	className: string;
	dropping: boolean;
}) {
	return (
		<svg
			aria-hidden="true"
			className={cn("shrink-0 overflow-hidden", className)}
			fill="none"
			stroke="currentColor"
			strokeLinecap="round"
			strokeLinejoin="round"
			strokeWidth={2}
			viewBox="0 0 24 24"
		>
			<path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
			<motion.g
				animate={
					dropping
						? { y: [-12, 0, 3], opacity: [0, 1, 0] }
						: { y: 0, opacity: 1 }
				}
				initial={false}
				transition={dropping ? DROP : SPRING_PRESS}
			>
				<path d="M12 3v11" />
				<path d="M7.5 9.5L12 14l4.5-4.5" />
			</motion.g>
		</svg>
	);
}

/**
 * The label row. It is drawn twice, identically: in ink on the button, and
 * in the fill's colour on the fill, clipped to the progress. Where the fill
 * has reached, you see the second copy.
 */
export function ButtonContent({
	dims,
	label,
	measured,
	meta,
	onFill,
	percent,
	phase,
	reduce,
}: {
	dims: Dims;
	label: string;
	measured: boolean;
	meta?: string;
	onFill: boolean;
	percent: number;
	phase: Phase;
	reduce: boolean;
}) {
	const done = phase === "done";
	const working = phase === "downloading";
	return (
		<motion.span
			animate={{ opacity: done ? 0 : 1, scale: done && !reduce ? 0.9 : 1 }}
			aria-hidden={onFill || undefined}
			className={cn(
				"flex items-center justify-center whitespace-nowrap",
				dims.gap
			)}
			initial={false}
			transition={done ? FADE : { ...FADE, delay: 0.12 }}
		>
			<TrayIcon className={dims.icon} dropping={working && !reduce} />
			<span className="inline-flex items-center gap-1.5">
				<TextMorph>{label}</TextMorph>
				{phase === "idle" && meta ? (
					<span className="tabular-nums opacity-55">{meta}</span>
				) : null}
				{working && measured ? (
					// A fixed slot, so the label never shifts as the number grows.
					<motion.span
						animate={{ opacity: 1 }}
						className="inline-block w-[4ch] text-left tabular-nums"
						initial={{ opacity: 0 }}
						transition={FADE}
					>
						{percent}%
					</motion.span>
				) : null}
			</span>
		</motion.span>
	);
}

/** Fine stripes drifting through the fill while it works. */
export function Stripes({ working }: { working: boolean }) {
	return (
		<motion.span
			animate={working ? { x: [0, -STRIPE], opacity: 1 } : { x: 0, opacity: 0 }}
			className="absolute inset-y-0 -right-4 -left-4"
			initial={false}
			style={{
				backgroundImage:
					"repeating-linear-gradient(-45deg, transparent 0 6px, color-mix(in oklab, currentColor 12%, transparent) 6px 8px)",
			}}
			transition={working ? { x: DRIFT, opacity: FADE } : FADE}
		/>
	);
}

/** The badge's check, popping in once the pill has folded. */
export function CheckBadge({
	className,
	done,
	reduce,
}: {
	className: string;
	done: boolean;
	reduce: boolean;
}) {
	return (
		<AnimatePresence>
			{done ? (
				<motion.svg
					animate={{ scale: 1, opacity: 1 }}
					aria-hidden="true"
					className={cn("absolute text-background", className)}
					exit={{ scale: reduce ? 1 : 0.6, opacity: 0, transition: EXIT }}
					fill="none"
					initial={{ scale: reduce ? 1 : 0.4, opacity: 0 }}
					key="check"
					stroke="currentColor"
					strokeLinecap="round"
					strokeLinejoin="round"
					strokeWidth={2.75}
					transition={{
						scale: reduce ? INSTANT : POP,
						opacity: { ...FADE, delay: reduce ? 0 : 0.16 },
					}}
					viewBox="0 0 24 24"
				>
					<motion.path
						animate={{ pathLength: 1 }}
						d="M4.5 12.5l5 5L19.5 7"
						initial={{ pathLength: reduce ? 1 : 0 }}
						transition={reduce ? INSTANT : DRAW}
					/>
				</motion.svg>
			) : null}
		</AnimatePresence>
	);
}

/** Screen reader news: the live progress, and a polite line when it ends. */
export function Announcements({
	doneName,
	measured,
	percent,
	phase,
	progressLabel,
}: {
	doneName?: string;
	measured: boolean;
	percent: number;
	phase: Phase;
	progressLabel: string;
}) {
	return (
		<>
			{/* Outside the button: a button's children are not read as their own roles. */}
			{phase === "downloading" ? (
				<span
					aria-label={progressLabel}
					aria-valuemax={100}
					aria-valuemin={0}
					aria-valuenow={measured ? percent : undefined}
					className="sr-only"
					role="progressbar"
				/>
			) : null}
			<span aria-live="polite" className="sr-only">
				{phase === "done" ? doneName : ""}
			</span>
		</>
	);
}
