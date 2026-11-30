/* Adapted from React Bits MorphSlider by David Haz; see MORPH-SLIDER-LICENSE.md. */

import NextImage from "next/image";
import type { CSSProperties, HTMLAttributes } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { type EngineOptions, MorphEngine } from "./morph-slider-engine";
import type { MorphItem, MorphTransition } from "./morph-slider-types";

export type { MorphItem, MorphTransition } from "./morph-slider-types";

function getMorphItemKey(item: MorphItem): string {
	return item.id ?? `${item.caption ?? ""}-${item.image}`;
}

export interface MorphSliderProps
	extends Omit<HTMLAttributes<HTMLDivElement>, "children"> {
	aberration?: number;
	autoplay?: boolean;
	autoplayDelay?: number;
	drift?: number;
	duration?: number;
	ease?: string;
	intensity?: number;
	items?: MorphItem[];
	loop?: boolean;
	onIndexChange?: (index: number) => void;
	overlayColor?: string;
	radius?: number;
	scale?: number;
	showCaptions?: boolean;
	showControls?: boolean;
	showIndicators?: boolean;
	startIndex?: number;
	transition?: MorphTransition;
}
const DEFAULT_ITEMS: MorphItem[] = [
	{
		image:
			"https://images.unsplash.com/photo-1782977389500-dd7adad33ebe?q=80&w=1600&auto=format&fit=crop",
		caption: "One",
	},
	{
		image:
			"https://images.unsplash.com/photo-1781499455083-6ccc3beb20cd?q=80&w=1600&auto=format&fit=crop",
		caption: "Two",
	},
	{
		image:
			"https://images.unsplash.com/photo-1776394254711-4a0d7345269a?q=80&w=1600&auto=format&fit=crop",
		caption: "Three",
	},
	{
		image:
			"https://images.unsplash.com/photo-1781242629922-6f39cc3671cd?q=80&w=1600&auto=format&fit=crop",
		caption: "Four",
	},
];

function getMorphStepState(
	index: number,
	current: number
): "active" | "past" | "pending" {
	if (index === current) {
		return "active";
	}
	if (index < current) {
		return "past";
	}
	return "pending";
}


export default function MorphSlider({
	items = DEFAULT_ITEMS,
	startIndex = 0,
	transition = "melt",
	duration = 1.1,
	ease = "power2.inOut",
	intensity = 0.55,
	scale = 2.4,
	aberration = 0.35,
	drift = 0.4,
	autoplay = false,
	autoplayDelay = 4,
	loop = true,
	radius = 16,
	overlayColor = "#000000",
	showCaptions = true,
	showControls = true,
	showIndicators = true,
	className = "",
	onIndexChange,
	...props
}: MorphSliderProps) {
	const rootRef = useRef<HTMLElement>(null);
	const containerRef = useRef<HTMLDivElement>(null);
	const engineRef = useRef<MorphEngine | null>(null);
	const [index, setIndex] = useState(startIndex);
	const [hovering, setHovering] = useState(false);
	const [webglUnavailable, setWebglUnavailable] = useState(false);
	const optsRef = useRef<EngineOptions>({
		transition,
		duration,
		ease,
		intensity,
		scale,
		aberration,
		drift,
		overlayColor,
		loop,
	});
	optsRef.current = {
		transition,
		duration,
		ease,
		intensity,
		scale,
		aberration,
		drift,
		overlayColor,
		loop,
	};

	useEffect(() => {
		if (!containerRef.current) {
			return;
		}
		const reducedMotion = window.matchMedia(
			"(prefers-reduced-motion: reduce)"
		).matches;
		let engine: MorphEngine;
		try {
			engine = new MorphEngine(containerRef.current, {
				items,
				startIndex,
				reducedMotion,
				dprCap: 2,
				getOptions: () => optsRef.current,
				onIndexChange: (nextIndex) => {
					setIndex(nextIndex);
					onIndexChange?.(nextIndex);
				},
			});
		} catch {
			setWebglUnavailable(true);
			return;
		}
		setWebglUnavailable(false);
		engineRef.current = engine;
		setIndex(startIndex);

		return () => {
			engine.destroy();
			engineRef.current = null;
		};
	}, [items, onIndexChange, startIndex]);
	const handleNext = useCallback(() => {
		const engine = engineRef.current;
		if (engine) {
			engine.next();
			return;
		}
		if (items.length < 2 || (!loop && index === items.length - 1)) {
			return;
		}
		const nextIndex = index === items.length - 1 ? 0 : index + 1;
		setIndex(nextIndex);
		onIndexChange?.(nextIndex);
	}, [index, items.length, loop, onIndexChange]);
	const handlePrev = useCallback(() => {
		const engine = engineRef.current;
		if (engine) {
			engine.prev();
			return;
		}
		if (items.length < 2 || (!loop && index === 0)) {
			return;
		}
		const nextIndex = index === 0 ? items.length - 1 : index - 1;
		setIndex(nextIndex);
		onIndexChange?.(nextIndex);
	}, [index, items.length, loop, onIndexChange]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: reset the delay after each slide change.
	useEffect(() => {
		if (!autoplay || hovering) {
			return;
		}
		const id = window.setTimeout(handleNext, Math.max(autoplayDelay, 1) * 1000);
		return () => window.clearTimeout(id);
	}, [autoplay, autoplayDelay, handleNext, hovering, index]);
	useEffect(() => {
		const root = rootRef.current;
		if (!root) {
			return;
		}
		const onPointerEnter = () => setHovering(true);
		const onPointerLeave = () => setHovering(false);
		const onFocusIn = () => setHovering(true);
		const onFocusOut = (event: FocusEvent) => {
			if (
				!(
					event.relatedTarget instanceof Node &&
					root.contains(event.relatedTarget)
				)
			) {
				setHovering(false);
			}
		};
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === "ArrowRight") {
				event.preventDefault();
				handleNext();
			} else if (event.key === "ArrowLeft") {
				event.preventDefault();
				handlePrev();
			}
		};
		root.addEventListener("pointerenter", onPointerEnter);
		root.addEventListener("pointerleave", onPointerLeave);
		root.addEventListener("focusin", onFocusIn);
		root.addEventListener("focusout", onFocusOut);
		root.addEventListener("keydown", onKeyDown);
		return () => {
			root.removeEventListener("pointerenter", onPointerEnter);
			root.removeEventListener("pointerleave", onPointerLeave);
			root.removeEventListener("focusin", onFocusIn);
			root.removeEventListener("focusout", onFocusOut);
			root.removeEventListener("keydown", onKeyDown);
		};
	}, [handleNext, handlePrev]);
	useEffect(() => {
		const el = containerRef.current;
		if (!el) {
			return;
		}
		let startX = 0;
		let width = 1;
		let active = false;
		const onDown = (e: PointerEvent) => {
			const rect = el.getBoundingClientRect();
			width = rect.width || 1;
			startX = e.clientX;
			const px = (e.clientX - rect.left) / rect.width;
			const py = (e.clientY - rect.top) / rect.height;
			engineRef.current?.setPointer(px, 1 - py);
			active = engineRef.current?.beginDrag() ?? false;
			if (active && el.setPointerCapture) {
				try {
					el.setPointerCapture(e.pointerId);
				} catch {
					// Pointer capture may already be released by the browser.
				}
			}
		};
		const onMove = (e: PointerEvent) => {
			if (!active) {
				return;
			}
			const ndx = (e.clientX - startX) / width;
			engineRef.current?.drag(ndx);
		};
		const onUp = () => {
			if (!active) {
				return;
			}
			active = false;
			engineRef.current?.endDrag();
		};
		el.addEventListener("pointerdown", onDown);
		el.addEventListener("pointermove", onMove);
		el.addEventListener("pointerup", onUp);
		el.addEventListener("pointercancel", onUp);

		return () => {
			el.removeEventListener("pointerdown", onDown);
			el.removeEventListener("pointermove", onMove);
			el.removeEventListener("pointerup", onUp);
			el.removeEventListener("pointercancel", onUp);
		};
	}, []);
	const hasCaptions = items.some((item) => item.caption);
	const fallbackImage =
		items[index]?.fallbackImage ??
		items[index]?.image ??
		items[0]?.fallbackImage ??
		items[0]?.image;
	return (
		<section
			aria-label={props["aria-label"] ?? "Image morph slider"}
			aria-roledescription="carousel"
			className={`morph-slider ${className}`.trim()}
			ref={rootRef}
			style={
				{
					borderRadius: `${radius}px`,
					"--ms-swap": `${(duration * 0.66).toFixed(3)}s`,
					"--ms-dot": `${(duration * 0.45).toFixed(3)}s`,
					"--ms-autoplay-delay": `${Math.max(autoplayDelay, 1)}s`,
					backgroundImage: fallbackImage
						? `url("${fallbackImage}")`
						: undefined,
					backgroundPosition: "center",
					backgroundSize: "cover",
				} as CSSProperties
			}
			{...props}
		>
			<div
				aria-hidden="true"
				className="morph-slider-stage"
				ref={containerRef}
			/>
			{webglUnavailable && (
				<NextImage
					alt=""
					aria-hidden="true"
					className="absolute inset-0 h-full w-full object-cover"
					height={640}
					loading="eager"
					src={fallbackImage ?? ""}
					unoptimized
					width={1600}
				/>
			)}
			{showCaptions && hasCaptions && (
				<div aria-live="polite" className="morph-slider-caption">
					{items.map((item, i) =>
						item.caption ? (
							<span
								aria-hidden={i === index ? undefined : true}
								className={`morph-slider-caption-text ${i === index ? "is-active" : ""}`}
								key={getMorphItemKey(item)}
							>
								{item.caption}
							</span>
						) : null
					)}
				</div>
			)}
			{showControls && (
				<div className="morph-slider-controls">
					<button
						aria-label="Previous slide"
						className="morph-slider-btn"
						onClick={handlePrev}
						type="button"
					>
						<svg aria-hidden="true" height="18" viewBox="0 0 24 24" width="18">
							<path
								d="M15 5l-7 7 7 7"
								fill="none"
								stroke="currentColor"
								strokeLinecap="round"
								strokeLinejoin="round"
								strokeWidth="2"
							/>
						</svg>
					</button>
					<button
						aria-label="Next slide"
						className="morph-slider-btn"
						onClick={handleNext}
						type="button"
					>
						<svg aria-hidden="true" height="18" viewBox="0 0 24 24" width="18">
							<path
								d="M9 5l7 7-7 7"
								fill="none"
								stroke="currentColor"
								strokeLinecap="round"
								strokeLinejoin="round"
								strokeWidth="2"
							/>
						</svg>
					</button>
				</div>
			)}
			{showIndicators && (
				<div
					aria-label="Slides"
					className="morph-slider-indicators"
					role="tablist"
				>
					{items.map((item, i) => {
						const state = getMorphStepState(i, index);
						return (
							<button
								aria-label={`Go to slide ${i + 1}`}
								aria-selected={i === index}
								className={`morph-slider-dot is-${state}`}
								data-state={state}
								key={getMorphItemKey(item)}
								onClick={() => {
									const engine = engineRef.current;
									if (i === index) {
										return;
									}
									if (engine) {
										engine.goTo(i > index ? 1 : -1);
										return;
									}
									setIndex(i);
									onIndexChange?.(i);
								}}
								role="tab"
								type="button"
							/>
						);
					})}
				</div>
			)}
		</section>
	);
}
