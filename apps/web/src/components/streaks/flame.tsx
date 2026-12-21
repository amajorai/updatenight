"use client";

import { useEffect, useRef, useState } from "react";

import { streakFlame, streakIntensity, streakTier } from "./streak-tiers";

/**
 * The flame itself: a canvas that flame-renderer.ts draws on, placed round
 * what it wraps by streak-fire.css. Nothing for 0 or 1 day. Ported from
 * titan.tf (titantf/titan, packages/site/src/components/streaks/flame.tsx).
 *
 * If the renderer cannot load (an old tab after a release), the CSS burns a
 * simpler flame and the error goes to the console, so it is never silent.
 */
export function Flame({ days }: { days: number }) {
	const tierId = streakTier(days)?.id;
	const intensity = streakIntensity(days);
	const canvas = useRef<HTMLCanvasElement>(null);
	const [plain, setPlain] = useState(false);
	useEffect(() => {
		const el = canvas.current;
		const look = streakFlame(intensity);
		if (!(el && look && tierId)) {
			return;
		}
		// The renderer comes as its own chunk, so pages carry it only once a
		// flame is lit.
		let stop: (() => void) | undefined;
		let gone = false;
		import("./flame-renderer")
			.then(({ mountFlame }) => {
				if (!gone) {
					stop = mountFlame(el, look);
				}
			})
			.catch((error: unknown) => {
				setPlain(true);
				console.error("Streak fire", error);
			});
		return () => {
			gone = true;
			stop?.();
		};
	}, [intensity, tierId]);
	if (intensity === "none") {
		return null;
	}
	return (
		<span
			aria-hidden="true"
			className="streak-fire"
			data-intensity={intensity}
			data-plain={plain ? "" : undefined}
			data-streak-tier={tierId}
		>
			<canvas className="streak-fire__flame" ref={canvas} />
		</span>
	);
}
