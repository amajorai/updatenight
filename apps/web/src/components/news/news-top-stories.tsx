"use client";

import { Button } from "@updatenight/ui/components/button";
import { cn } from "@updatenight/ui/lib/utils";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
	type CSSProperties,
	type FocusEvent,
	type KeyboardEvent,
	type PointerEvent,
	useEffect,
	useRef,
	useState,
} from "react";
import { NewsLead, type NewsStory } from "./news-card";
import "./news-top-stories.css";

/** Seconds a story stays up before the next one. */
export const TOP_STORY_SECONDS = 7;
/** A sideways touch move longer than this, in px, turns the story. */
const SWIPE_PX = 48;

export type DotState = "past" | "active" | "next";

/** Where a dot sits relative to the story on show. */
export function dotState(dot: number, current: number): DotState {
	if (dot === current) {
		return "active";
	}
	return dot < current ? "past" : "next";
}

/** The index `step` stories away from `current`, wrapping round. */
export function wrapIndex(current: number, step: number, count: number) {
	return (((current + step) % count) + count) % count;
}

/**
 * The top stories on the news page, one at a time, with the site's timed
 * indicator under them: the current dot fills over the time the story stays
 * up, then the next story comes in. Hover, focus or a hidden tab pause it;
 * the arrows, the dots, a swipe or the arrow keys move it. With reduced
 * motion it never turns by itself.
 */
export function NewsTopStories({ stories }: { stories: NewsStory[] }) {
	const [current, setCurrent] = useState(0);
	const [hovered, setHovered] = useState(false);
	const [focused, setFocused] = useState(false);
	const [hidden, setHidden] = useState(false);
	const swipe = useRef<{ x: number; y: number } | null>(null);
	const swiped = useRef(false);
	const count = stories.length;
	const paused = hovered || focused || hidden;

	useEffect(() => {
		const sync = () => setHidden(document.visibilityState === "hidden");
		sync();
		document.addEventListener("visibilitychange", sync);
		return () => document.removeEventListener("visibilitychange", sync);
	}, []);

	const go = (step: number) => setCurrent((i) => wrapIndex(i, step, count));

	const onKeyDown = (event: KeyboardEvent) => {
		if (event.key === "ArrowRight") {
			event.preventDefault();
			go(1);
		} else if (event.key === "ArrowLeft") {
			event.preventDefault();
			go(-1);
		}
	};

	const onBlur = (event: FocusEvent<HTMLElement>) => {
		if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
			setFocused(false);
		}
	};

	const onPointerDown = (event: PointerEvent) => {
		swiped.current = false;
		swipe.current =
			event.pointerType === "mouse"
				? null
				: { x: event.clientX, y: event.clientY };
	};

	const onPointerUp = (event: PointerEvent) => {
		const start = swipe.current;
		swipe.current = null;
		if (!start) {
			return;
		}
		const dx = event.clientX - start.x;
		const dy = event.clientY - start.y;
		if (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(dy)) {
			swiped.current = true;
			go(dx < 0 ? 1 : -1);
		}
	};

	return (
		// biome-ignore lint/a11y/noNoninteractiveElementInteractions: the WAI-ARIA carousel pattern; the arrow keys turn it from any focused control inside, and hover pauses it
		<section
			aria-label="Top stories"
			aria-roledescription="carousel"
			className="news-top mb-12"
			data-paused={paused}
			onBlur={onBlur}
			onFocus={() => setFocused(true)}
			onKeyDown={onKeyDown}
			onPointerEnter={(event) => {
				if (event.pointerType === "mouse") {
					setHovered(true);
				}
			}}
			onPointerLeave={() => setHovered(false)}
			style={{ "--news-top-delay": `${TOP_STORY_SECONDS}s` } as CSSProperties}
		>
			{/* A swipe is not a click on the story's link under the finger. */}
			<div
				aria-live={paused ? "polite" : "off"}
				className="grid touch-pan-y"
				onClickCapture={(event) => {
					if (swiped.current) {
						event.preventDefault();
						event.stopPropagation();
						swiped.current = false;
					}
				}}
				onPointerCancel={() => {
					swipe.current = null;
				}}
				onPointerDown={onPointerDown}
				onPointerUp={onPointerUp}
			>
				{stories.map((story, i) => {
					const shown = i === current;
					return (
						// biome-ignore lint/a11y/useSemanticElements: one slide of the carousel pattern, not a set of form fields
						<div
							aria-hidden={!shown}
							aria-label={`${i + 1} of ${count}`}
							aria-roledescription="slide"
							className={cn(
								"news-top-slide col-start-1 row-start-1 transition-opacity duration-500 ease-out motion-reduce:transition-none",
								shown ? "opacity-100" : "pointer-events-none opacity-0"
							)}
							inert={!shown}
							key={story._id}
							role="group"
						>
							<NewsLead
								className="mb-0"
								label="Top stories"
								priority={i === 0}
								story={story}
							/>
						</div>
					);
				})}
			</div>

			<div className="mt-5 flex items-center justify-between gap-4">
				<div className="flex items-center gap-1">
					{stories.map((story, i) => {
						const state = dotState(i, current);
						return (
							<button
								aria-current={state === "active" ? "true" : undefined}
								aria-label={`Top story ${i + 1} of ${count}: ${story.title}`}
								className="group/dot flex h-6 items-center rounded-full px-1 outline-none focus-visible:ring-2 focus-visible:ring-ring"
								key={story._id}
								onClick={() => setCurrent(i)}
								type="button"
							>
								<span className="news-top-dot" data-state={state}>
									{state === "active" && (
										<span
											className="news-top-fill"
											key={current}
											onAnimationEnd={() => go(1)}
										/>
									)}
								</span>
							</button>
						);
					})}
				</div>
				<div className="flex items-center gap-1.5">
					<Button
						aria-label="Previous top story"
						onClick={() => go(-1)}
						size="icon-sm"
						variant="ghost"
					>
						<ChevronLeft aria-hidden="true" className="size-4" />
					</Button>
					<Button
						aria-label="Next top story"
						onClick={() => go(1)}
						size="icon-sm"
						variant="ghost"
					>
						<ChevronRight aria-hidden="true" className="size-4" />
					</Button>
				</div>
			</div>
		</section>
	);
}
