"use client";

import { cn } from "@updatenight/ui/lib/utils";
import { type CSSProperties, useEffect, useRef, useState } from "react";

/*
 * Step player: the control under every carousel. Adapted from Bencho's
 * Step player block (https://bencho.dev/blocks/step-player, MIT licence),
 * made controlled so a carousel owns the slide and the player owns the
 * clock.
 *
 * Every dot is a pill with a left and a right edge. The current step is
 * the dot whose slot is wide, and its ink fills while the step runs. When
 * it is full the edges ease to the next layout, which moves the bar, and a
 * small wave runs through the dots the bar crossed. From the last step it
 * goes back to the first, crossing the whole row.
 */

const DOT = 8;
const BAR = 36;
const GAP = 8;
const PAD = 14;
const H = DOT + PAD * 2;

/** The slide from one step to the next, and the wave after it (ms). */
const MOVE = 520;
const LEAD = 60;
const RISE = 300;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const easeOut = (u: number) => 1 - (1 - u) ** 3;
const QUART = (t: number) => 1 - (1 - t) ** 4;
const SWING = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

/** Where each dot's two edges belong, for a given current step. */
function layout(n: number, at: number): [number, number][] {
	const out: [number, number][] = [];
	let x = 0;
	for (let i = 0; i < n; i++) {
		const w = i === at ? BAR : DOT;
		out.push([x, x + w]);
		x += w + GAP;
	}
	return out;
}

/** The wake from its knob: lift, how many dots back, the landing's share. */
const wakeOf = (w: number) => ({
	amp: mix(0.26, 0.34, w),
	reach: 1 + Math.round(w * 7),
	self: mix(-0.7, 0.3, w),
	stagger: mix(70, 55, w),
});

const SETTLE_K = 0.16;
const SETTLE_D = 1 - 2 * Math.sqrt(SETTLE_K);

interface Tween {
	from: number;
	t0: number;
	to: number;
}
interface Edge {
	tw?: Tween;
	v: number;
	x: number;
}
interface Dot {
	ink: number;
	l: Edge;
	r: Edge;
}

type Wake = ReturnType<typeof wakeOf>;
interface Wave {
	from: number;
	origin: number;
	t0: number;
}

const waveLength = (w: Wake) => LEAD + (w.reach + 1) * w.stagger + RISE;

/** Moves one edge a frame toward its slot. True while it still moves. */
function stepEdge(
	e: Edge,
	target: number,
	t: number,
	dt: number,
	still: boolean
): boolean {
	if (still) {
		e.x = target;
		e.v = 0;
		e.tw = undefined;
		return false;
	}
	if (e.tw) {
		const u = clamp((t - e.tw.t0) / MOVE, 0, 1);
		e.x = mix(e.tw.from, e.tw.to, easeOut(u));
		if (u >= 1) {
			e.tw = undefined;
		}
		return true;
	}
	e.v += (target - e.x) * SETTLE_K * dt;
	e.v *= SETTLE_D ** dt;
	e.x += e.v * dt;
	if (Math.abs(target - e.x) < 0.02 && Math.abs(e.v) < 0.02) {
		e.x = target;
		e.v = 0;
		return false;
	}
	return true;
}

/** Visited steps are full ink, the current one is the fill, the rest empty. */
function inkWanted(i: number, cur: number, prog: number) {
	if (i < cur) {
		return 1;
	}
	return i === cur ? prog : 0;
}

/** One dot, one frame: both edges and the ink. True while anything moves. */
function stepDot(
	d: Dot,
	[l, r]: [number, number],
	want: number,
	t: number,
	dt: number,
	still: boolean
): boolean {
	const left = stepEdge(d.l, l, t, dt, still);
	const right = stepEdge(d.r, r, t, dt, still);
	const next = still ? want : d.ink + (want - d.ink) * Math.min(1, 0.22 * dt);
	d.ink = Math.abs(want - next) < 0.002 ? want : next;
	return left || right || d.ink !== want;
}

/**
 * When a dot answers the wave, in ms after it starts, and how much. Only the
 * dots the bar crossed answer, in the order it crossed them, as far back as
 * the wake reaches; the landing bar answers last. -1 is not at all.
 */
function waveDelay(w: Wave, i: number, wk: Wake) {
	const span = Math.abs(w.origin - w.from);
	if (i === w.origin) {
		return { delay: Math.min(span, wk.reach) * wk.stagger, share: wk.self };
	}
	const lo = Math.min(w.from, w.origin);
	const hi = Math.max(w.from, w.origin);
	const k = Math.abs(i - w.from);
	if (i < lo || i > hi || span - k > wk.reach) {
		return { delay: -1, share: 0 };
	}
	return { delay: (k - Math.max(0, span - wk.reach)) * wk.stagger, share: 1 };
}

/** How tall a dot stands this frame, as a scale on its height. */
function waveScale(w: Wave | null, i: number, wk: Wake, now: number) {
	if (!w) {
		return 1;
	}
	const { delay, share } = waveDelay(w, i, wk);
	if (delay < 0) {
		return 1;
	}
	const u = (now - w.t0 - LEAD - delay) / RISE;
	return u > 0 && u < 1 ? 1 + Math.sin(Math.PI * u) * wk.amp * share : 1;
}

function useTween(to: number, ms: number, instant: boolean, ease = QUART) {
	const [at, setAt] = useState(to);
	const cur = useRef(to);
	useEffect(() => {
		if (instant) {
			cur.current = to;
			setAt(to);
			return;
		}
		const from = cur.current;
		if (from === to) {
			return;
		}
		const t0 = performance.now();
		let raf = 0;
		const step = (now: number) => {
			const t = Math.min(1, (now - t0) / ms);
			cur.current = from + (to - from) * ease(t);
			setAt(cur.current);
			raf = t < 1 ? requestAnimationFrame(step) : 0;
		};
		raf = requestAnimationFrame(step);
		return () => cancelAnimationFrame(raf);
	}, [to, ms, instant, ease]);
	return at;
}

/* The play and pause marks are the same two quads, so the button morphs
   between them instead of swapping icons. */
const PAUSE_L = [6, 4, 10, 4, 10, 20, 6, 20] as const;
const PLAY_L = [6.5, 4, 13.25, 8, 13.25, 16, 6.5, 20] as const;
const PAUSE_R = [14, 4, 18, 4, 18, 20, 14, 20] as const;
const PLAY_R = [13.25, 8, 20, 12, 20, 12, 13.25, 16] as const;

function quad(a: readonly number[], b: readonly number[], t: number) {
	let d = "";
	for (let i = 0; i < 8; i += 2) {
		const x = mix(a[i] ?? 0, b[i] ?? 0, t).toFixed(2);
		const y = mix(a[i + 1] ?? 0, b[i + 1] ?? 0, t).toFixed(2);
		d += `${i ? "L" : "M"}${x} ${y}`;
	}
	return `${d}Z`;
}

function Mark({ playing, still }: { playing: boolean; still: boolean }) {
	const t = useTween(playing ? 0 : 1, 300, still, SWING);
	const goo = Math.sin(clamp(t, 0, 1) * Math.PI);
	const pull = 1.6 * goo;
	const tip = (playing ? -9 : 9) * goo;
	return (
		<svg
			aria-hidden="true"
			fill="currentColor"
			height={14}
			stroke="currentColor"
			strokeLinecap="round"
			strokeLinejoin="round"
			strokeWidth={2}
			style={{
				transformOrigin: "50% 50%",
				transform: `rotate(${tip}deg) scale(${1 - 0.13 * goo}, ${1 + 0.11 * goo})`,
			}}
			viewBox="0 0 24 24"
			width={14}
		>
			<path d={quad(PAUSE_L, PLAY_L, t)} transform={`translate(${pull} 0)`} />
			<path d={quad(PAUSE_R, PLAY_R, t)} transform={`translate(${-pull} 0)`} />
		</svg>
	);
}

export interface StepPlayerProps {
	/** Starts playing on load, unless the reader asked for reduced motion. */
	autoPlay?: boolean;
	className?: string;
	count: number;
	/** The step on show. The player animates to it when it changes. */
	index: number;
	/** Name of a step, for its dot's label. */
	labelFor?: (index: number) => string;
	/** Called when the fill runs out or a dot is picked. */
	onIndexChange: (index: number) => void;
	/** Seconds a step takes to fill, fixed or per step. */
	pace?: number | ((index: number) => number);
	/** Holds the fill where it is (hover, off screen) without pausing. */
	paused?: boolean;
	/** Colour of the two pills; the page's frame grey unless it sits on one. */
	surface?: string;
	/** How far back the ripple runs, 0 to 100. */
	wake?: number;
}

export function StepPlayer({
	autoPlay = true,
	className,
	count,
	index,
	labelFor,
	onIndexChange,
	pace = 5,
	paused = false,
	surface = "var(--frame, var(--muted))",
	wake = 100,
}: StepPlayerProps) {
	const n = Math.max(2, Math.round(count));
	const at = clamp(index, 0, n - 1);
	const wk = wakeOf(clamp(wake, 0, 100) / 100);

	const [playing, setPlaying] = useState(autoPlay);
	// Read after mount, so the server and first client render agree.
	const [still, setStill] = useState(false);
	useEffect(() => {
		const reduce = window.matchMedia?.(
			"(prefers-reduced-motion: reduce)"
		).matches;
		if (reduce) {
			setStill(true);
			setPlaying(false);
		}
	}, []);

	const [, setTick] = useState(0);
	const prog = useRef(0);
	const dots = useRef<Dot[]>([]);
	const raf = useRef(0);
	const wave = useRef<Wave | null>(null);
	const shown = useRef(at);
	const live = useRef({ n, pace, wk, still, run: playing && !paused });
	live.current = { n, pace, wk, still, run: playing && !paused };
	const change = useRef(onIndexChange);
	change.current = onIndexChange;

	if (dots.current.length !== n) {
		dots.current = layout(n, at).map(([l, r], i) => ({
			l: { x: l, v: 0 },
			r: { x: r, v: 0 },
			ink: i < at ? 1 : 0,
		}));
		shown.current = at;
	}

	/** Runs the fill; when the bar is full, moves on (the last goes to the first). */
	const fill = (dt: number) => {
		const { run, pace: p, n: total } = live.current;
		if (!run) {
			return false;
		}
		const cur = shown.current;
		const secs = typeof p === "function" ? p(cur) : p;
		prog.current += (dt * 16.67) / (Math.max(0.5, secs) * 1000);
		if (prog.current >= 1) {
			prog.current = 0;
			const next = cur < total - 1 ? cur + 1 : 0;
			move(next);
			change.current(next);
		}
		return true;
	};

	const loop = () => {
		if (raf.current) {
			return;
		}
		let prev = 0;
		const tick = (t: number) => {
			const dt = prev ? clamp((t - prev) / 16.67, 0, 2.5) : 1;
			prev = t;
			const { n: total, wk: w, still: s } = live.current;
			let busy = fill(dt);
			const cur = shown.current;
			const slots = layout(total, cur);
			dots.current.forEach((d, i) => {
				const want = inkWanted(i, cur, prog.current);
				if (stepDot(d, slots[i] ?? [0, 0], want, t, dt, s)) {
					busy = true;
				}
			});
			if (wave.current && t - wave.current.t0 < waveLength(w)) {
				busy = true;
			} else {
				wave.current = null;
			}
			setTick((k) => k + 1);
			raf.current = busy ? requestAnimationFrame(tick) : 0;
		};
		raf.current = requestAnimationFrame(tick);
	};

	/** Every edge gets one timed move to its new place; the wave follows. */
	function move(to: number) {
		const from = shown.current;
		if (to === from) {
			return;
		}
		const will = layout(live.current.n, to);
		const now = performance.now();
		if (!live.current.still) {
			dots.current.forEach((d, i) => {
				const [l, r] = will[i] ?? [0, 0];
				d.l.tw = { from: d.l.x, to: l, t0: now };
				d.r.tw = { from: d.r.x, to: r, t0: now };
			});
			wave.current = { t0: now, origin: to, from };
		}
		shown.current = to;
		loop();
	}

	useEffect(
		() => () => {
			cancelAnimationFrame(raf.current);
			raf.current = 0;
		},
		[]
	);

	// The carousel moved on its own (a swipe, an arrow, a picture picked).
	// biome-ignore lint/correctness/useExhaustiveDependencies: move reads refs only
	useEffect(() => {
		if (at !== shown.current) {
			prog.current = 0;
			move(at);
		}
	}, [at]);

	// Start or restart the loop whenever something it reads changes.
	// biome-ignore lint/correctness/useExhaustiveDependencies: loop reads refs only
	useEffect(() => {
		loop();
	}, [n, playing, paused, still]);

	const pick = (i: number) => {
		if (i === shown.current) {
			return;
		}
		prog.current = 0;
		move(i);
		change.current(i);
	};

	const now = typeof performance === "undefined" ? 0 : performance.now();
	const shape = (d: Dot, i: number) => {
		const sy = waveScale(wave.current, i, wk, now);
		return `translateX(${d.l.x.toFixed(2)}px) scaleY(${sy.toFixed(3)})`;
	};

	const width = layout(n, 0).at(-1)?.[1] ?? 0;
	const vars = {
		"--spl-slab": surface,
		"--spl-ink": "var(--foreground)",
		"--spl-dot": `color-mix(in oklab, var(--foreground) 16%, ${surface})`,
	} as CSSProperties;

	return (
		<fieldset
			aria-label={`Step ${shown.current + 1} of ${n}`}
			className={cn(
				"m-0 flex min-w-0 items-center justify-center gap-2 border-0 p-0",
				className
			)}
			data-step-player=""
			style={vars}
		>
			<div
				className="flex items-center justify-center bg-[var(--spl-slab)]"
				style={{ padding: PAD, borderRadius: H / 2 }}
			>
				<div className="relative flex-none" style={{ width, height: DOT }}>
					{dots.current.map((d, i) => {
						const w = Math.max(0, d.r.x - d.l.x);
						const current = i === shown.current;
						return (
							<button
								aria-current={current ? "step" : undefined}
								aria-label={labelFor ? labelFor(i) : `Step ${i + 1}`}
								className="absolute top-0 left-0 h-full cursor-pointer rounded-full border-0 bg-[var(--spl-dot)] p-0 outline-none after:absolute after:-inset-x-1 after:-inset-y-3 after:content-[''] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--spl-slab)]"
								// biome-ignore lint/suspicious/noArrayIndexKey: one dot per step, fixed order
								key={i}
								onClick={() => pick(i)}
								style={{ transform: shape(d, i), width: w }}
								type="button"
							>
								<i
									className="absolute top-0 left-0 h-full rounded-full bg-[var(--spl-ink)]"
									style={{
										width:
											d.ink > 0.001 ? Math.max(Math.min(DOT, w), w * d.ink) : 0,
										opacity: current ? Math.min(1, d.ink * 14) : 1,
									}}
								/>
							</button>
						);
					})}
				</div>
			</div>
			<div
				className="flex-none bg-[var(--spl-slab)] transition-[scale] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] has-[button:active]:scale-[0.96]"
				style={{ width: H, height: H, borderRadius: H / 2 }}
			>
				<button
					aria-label={playing ? "Pause" : "Play"}
					className="grid size-full cursor-pointer place-items-center rounded-[inherit] border-0 bg-transparent p-0 text-foreground/80 outline-none transition-colors hover:text-foreground/50 focus-visible:ring-2 focus-visible:ring-ring"
					onClick={() => setPlaying((p) => !p)}
					type="button"
				>
					<Mark playing={playing} still={still} />
				</button>
			</div>
		</fieldset>
	);
}
