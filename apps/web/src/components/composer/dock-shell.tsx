"use client";

import { cn } from "@updatenight/ui/lib/utils";
import { motion, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { SURFACE } from "./dock-parts";

/** The widest the dock gets once it is open. */
const OPEN_MAX = 640;
/** The widest the resting pill gets, with a long draft line in it. */
const REST_MAX = 420;
/** The corner of the open dock. */
const OPEN_RADIUS = 24;
/** The corner at rest: more than half the pill's height, so it is round. */
const REST_RADIUS = 26;
/** How long after opening or folding every change of size still springs. */
const MORPH_MS = 600;
/** A change smaller than this, as a new line while typing, is followed at once. */
const SMALL_STEP = 40;
const SPRING = { bounce: 0.14, duration: 0.48, type: "spring" } as const;
const FADE = { delay: 0.06, duration: 0.2 } as const;
const AT_ONCE = { duration: 0 } as const;

interface Size {
	height: number;
	/** Follow this size at once, without the spring. */
	quick: boolean;
	width: number;
}

/**
 * The dock's surface. At rest it is only as long as the pill's words; opened
 * it grows to the width of its column and the height of the editor, and
 * folds back the same way. What is inside is laid out at its final size at
 * once and stays where it will end up, so the words never stretch or slide
 * while the surface grows around them.
 */
export function DockShell({
	children,
	open,
}: {
	children: ReactNode;
	open: boolean;
}) {
	const column = useRef<HTMLDivElement>(null);
	const inside = useRef<HTMLDivElement>(null);
	const still = useReducedMotion();
	const [room, setRoom] = useState<number | null>(null);
	const [size, setSize] = useState<Size | null>(null);
	// The first draw shows the pill as it is; only later changes fade in.
	const [drawn, setDrawn] = useState(false);
	useEffect(() => setDrawn(true), []);

	useLayoutEffect(() => {
		const element = column.current;
		if (!element) {
			return;
		}
		const read = () => setRoom(element.clientWidth);
		read();
		const watch = new ResizeObserver(read);
		watch.observe(element);
		return () => watch.disconnect();
	}, []);

	const wasOpen = useRef(open);
	const flippedAt = useRef(Number.NEGATIVE_INFINITY);
	useLayoutEffect(() => {
		if (wasOpen.current !== open) {
			wasOpen.current = open;
			flippedAt.current = performance.now();
		}
	}, [open]);

	// Read again before the next paint when the dock opens, folds or gets a
	// new column width, and whenever the inside grows, as while typing.
	// biome-ignore lint/correctness/useExhaustiveDependencies: open and room change the inside's size, so they start a new reading
	useLayoutEffect(() => {
		const element = inside.current;
		if (!element) {
			return;
		}
		const read = () => {
			const height = element.offsetHeight;
			const width = element.offsetWidth;
			setSize((now) => {
				if (now && now.height === height && now.width === width) {
					return now;
				}
				const morphing = performance.now() - flippedAt.current < MORPH_MS;
				const small =
					now !== null &&
					Math.abs(now.height - height) < SMALL_STEP &&
					Math.abs(now.width - width) < SMALL_STEP;
				return { height, quick: now === null || (small && !morphing), width };
			});
		};
		read();
		const watch = new ResizeObserver(read);
		watch.observe(element);
		return () => watch.disconnect();
	}, [open, room]);

	const width = open
		? { width: room === null ? undefined : Math.min(room, OPEN_MAX) }
		: {
				maxWidth: room === null ? undefined : Math.min(room, REST_MAX),
				width: "max-content",
			};

	return (
		<div className="flex w-full justify-center" ref={column}>
			<motion.div
				animate={
					size
						? {
								borderRadius: open ? OPEN_RADIUS : REST_RADIUS,
								height: size.height,
								width: size.width,
							}
						: undefined
				}
				className={cn(
					SURFACE,
					"pointer-events-auto flex max-w-full items-end justify-center overflow-clip",
					// The corner before the first reading, and when it never has to move.
					open ? "rounded-[24px]" : "rounded-[26px]"
				)}
				data-dock-shell={open ? "open" : "rest"}
				initial={false}
				transition={still || size?.quick ? AT_ONCE : SPRING}
			>
				<div
					className={cn(
						"shrink-0",
						room === null && (open ? "w-full" : "max-w-[420px]")
					)}
					ref={inside}
					style={width}
				>
					<motion.div
						animate={{ opacity: 1 }}
						initial={drawn && !still ? { opacity: 0 } : false}
						key={open ? "open" : "rest"}
						transition={still ? AT_ONCE : FADE}
					>
						{children}
					</motion.div>
				</div>
			</motion.div>
		</div>
	);
}
