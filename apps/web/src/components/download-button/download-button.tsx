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
	type AnimationPlaybackControls,
	animate,
	type HTMLMotionProps,
	motion,
	useMotionTemplate,
	useMotionValue,
	useReducedMotion,
	useSpring,
	useTransform,
} from "motion/react";
import { useEffect, useRef, useState } from "react";
import { EASE_OUT, SPRING_GLIDE, SPRING_PRESS, SPRING_SWAP } from "./ease";
import {
	Announcements,
	ButtonContent,
	CheckBadge,
	FADE,
	INSTANT,
	type Phase,
	Stripes,
} from "./parts";

/**
 * How a download ended: "saved" when the page fetched the file and saved it
 * (the fill showed real progress), "started" when it handed the file to the
 * browser's own download, which reports no progress to the page.
 */
export type DownloadOutcome = "saved" | "started";

const MESSAGES = {
	download: "Download",
	downloading: "Downloading",
	downloaded: "Downloaded",
	started: "Download started",
	progress: "Download progress",
};

export type DownloadButtonMessages = typeof MESSAGES;

const SIZES = {
	sm: {
		height: 32,
		button: "h-8 text-[13px]",
		gap: "gap-1.5",
		icon: "size-3.5",
		check: "size-4",
	},
	md: {
		height: 40,
		button: "h-10 text-sm",
		gap: "gap-2",
		icon: "size-4",
		check: "size-5",
	},
	lg: {
		height: 44,
		button: "h-11 text-[14.5px]",
		gap: "gap-2",
		icon: "size-4",
		check: "size-5",
	},
} as const;

// At rest the button keeps the look of the site's own pills. While it works
// both kinds sit on the same quiet track, and the fill is the ink colour.
const VARIANTS = {
	solid: "bg-foreground text-background hover:opacity-85",
	soft: "bg-background text-foreground hover:bg-frame-hover",
} as const;
const TRACK = "bg-frame text-foreground";

export interface DownloadButtonProps
	extends Omit<HTMLMotionProps<"button">, "children" | "onChange"> {
	/**
	 * What is downloaded, for screen readers, such as "Desktop wallpaper, JPG,
	 * 765 KB". The visible label is read when it is left out.
	 */
	accessibleName?: string;
	/** Override any built-in string. */
	labels?: Partial<DownloadButtonMessages>;
	/** Quiet text after the label while idle, such as the file size. */
	meta?: string;
	/**
	 * Runs the download. Call `report` with real progress from 0 to 1 as bytes
	 * arrive; the fill only moves on real reports. Resolve with "started" when
	 * the browser took the file over, so the end is announced as started.
	 */
	onDownload: (
		report: (progress: number) => void
	) => Promise<DownloadOutcome | undefined>;
	size?: keyof typeof SIZES;
	variant?: keyof typeof VARIANTS;
	/** The pill's width in px. It folds into a round badge when done. */
	width?: number;
}

// The badge holds this long before it opens back into the button.
const DONE_MS = 1300;

function labelFor(phase: Phase, t: DownloadButtonMessages) {
	if (phase === "idle") {
		return t.download;
	}
	return phase === "downloading" ? t.downloading : t.downloaded;
}

/**
 * The name screen readers hear. The visible label can be a short word such
 * as "SVG", so the name always leads with the plain verb.
 */
function nameFor(
	phase: Phase,
	doneText: string,
	accessibleName: string | undefined
) {
	if (phase === "done") {
		return accessibleName ? `${doneText}: ${accessibleName}` : doneText;
	}
	if (!accessibleName) {
		return;
	}
	return `${phase === "downloading" ? MESSAGES.downloading : MESSAGES.download} ${accessibleName}`;
}

/**
 * Progress drives one value; a critically damped spring smooths uneven
 * reports into a steady sweep, and the clip and the edge both read it.
 */
function useFill(reduce: boolean) {
	const target = useMotionValue(0);
	const smooth = useSpring(target, SPRING_GLIDE);
	const progress = reduce ? target : smooth;
	const right = useTransform(progress, (value) => `${(1 - value) * 100}%`);
	const clip = useMotionTemplate`inset(0 ${right} 0 0)`;
	// The leading edge rides the fill: a full-width layer whose right edge
	// sits at the progress, moved by transform only.
	const edgeX = useTransform(progress, (value) => `${(value - 1) * 100}%`);
	const opacity = useMotionValue(0);
	return { clip, edgeX, opacity, smooth, target };
}

/**
 * A download where the whole button is the progress bar. The fill sweeps
 * across the pill as real bytes arrive, and the label turns to the fill's
 * text colour exactly where the fill passes. When it is done the pill folds
 * into a round badge with a check, then opens back into the button.
 */
export function DownloadButton({
	accessibleName,
	className,
	labels,
	meta,
	onClick,
	onDownload,
	size = "md",
	variant = "soft",
	width = 192,
	...rest
}: DownloadButtonProps) {
	const t = { ...MESSAGES, ...labels };
	const dims = SIZES[size];
	const reduce = Boolean(useReducedMotion());
	const [phase, setPhase] = useState<Phase>("idle");
	const [percent, setPercent] = useState(0);
	// The percentage shows only once real progress has been reported.
	const [measured, setMeasured] = useState(false);
	const [doneText, setDoneText] = useState(t.downloaded);
	const fill = useFill(reduce);
	const { opacity: fillOpacity, smooth, target } = fill;
	const drainRef = useRef<AnimationPlaybackControls | null>(null);

	const report = (value: number) => {
		const clamped = Math.min(1, Math.max(0, value));
		target.set(clamped);
		setPercent(Math.round(clamped * 100));
		setMeasured(true);
	};

	const reset = () => {
		target.jump(0);
		smooth.jump(0);
		setPercent(0);
		setMeasured(false);
	};

	// Done: hold the badge, then open back into the button as the colour
	// drains, and reset the fill under it once it is gone.
	useEffect(() => {
		if (phase !== "done") {
			return;
		}
		const id = setTimeout(() => {
			setPhase("idle");
			const drain = animate(fillOpacity, 0, { duration: 0.3, ease: EASE_OUT });
			drainRef.current = drain;
			drain.then(() => {
				if (drainRef.current !== drain) {
					return;
				}
				drainRef.current = null;
				target.jump(0);
				smooth.jump(0);
				setPercent(0);
				setMeasured(false);
			});
		}, DONE_MS);
		return () => clearTimeout(id);
	}, [phase, fillOpacity, target, smooth]);

	const start = async () => {
		// A press during the drain stops it, so it cannot pull the new fill to 0.
		drainRef.current?.stop();
		drainRef.current = null;
		reset();
		fillOpacity.set(1);
		setPhase("downloading");
		let outcome: DownloadOutcome | undefined;
		try {
			outcome = await onDownload(report);
		} catch {
			fillOpacity.set(0);
			reset();
			setPhase("idle");
			return;
		}
		report(1);
		setDoneText(outcome === "started" ? t.started : t.downloaded);
		setPhase("done");
	};

	const idle = phase === "idle";
	const working = phase === "downloading";
	const name = nameFor(phase, doneText, accessibleName);
	const contentProps = {
		dims,
		label: labelFor(phase, t),
		measured,
		meta,
		percent,
		phase,
		reduce,
	};

	return (
		<>
			<motion.button
				animate={{ width: phase === "done" ? dims.height : width }}
				aria-busy={working || undefined}
				aria-label={name}
				className={cn(
					"relative isolate inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-medium outline-none transition-[background-color,color,opacity] duration-200",
					"focus-visible:ring-2 focus-visible:ring-ring",
					dims.button,
					idle ? VARIANTS[variant] : TRACK,
					className
				)}
				initial={false}
				onClick={(event) => {
					onClick?.(event);
					if (event.defaultPrevented || !idle) {
						return;
					}
					start();
				}}
				// Folds into a round badge when done, and opens back out after.
				transition={{
					width: reduce ? INSTANT : SPRING_SWAP,
					scale: SPRING_PRESS,
				}}
				type="button"
				whileTap={reduce || !idle ? undefined : { scale: 0.96 }}
				{...rest}
			>
				<ButtonContent {...contentProps} onFill={false} />

				{/* The fill, clipped to the progress, with the second copy of the content on it. */}
				<motion.span
					aria-hidden="true"
					className="absolute inset-0 flex items-center justify-center overflow-hidden bg-foreground text-background"
					style={{ clipPath: fill.clip, opacity: fillOpacity }}
				>
					{/* Drawn also with less motion: the server cannot know the setting, and
					    leaving them out only in the browser breaks the first render. */}
					<Stripes working={working && !reduce} />
					{/* The soft leading edge, riding the front of the fill. */}
					<motion.span className="absolute inset-0" style={{ x: fill.edgeX }}>
						<motion.span
							animate={{ opacity: working ? 1 : 0 }}
							className="absolute inset-y-0 right-0 w-10 bg-gradient-to-r from-transparent to-background/30"
							initial={false}
							transition={FADE}
						/>
					</motion.span>
					<span className="relative">
						<ButtonContent {...contentProps} onFill />
					</span>
				</motion.span>

				<CheckBadge
					className={dims.check}
					done={phase === "done"}
					reduce={reduce}
				/>
			</motion.button>
			<Announcements
				doneName={name}
				measured={measured}
				percent={percent}
				phase={phase}
				progressLabel={t.progress}
			/>
		</>
	);
}
