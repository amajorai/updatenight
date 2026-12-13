"use client";

import { useEffect, useRef, useState } from "react";
import { HeartIcon } from "@/src/components/community/thread/action-icons";

/** Eight dots around the heart, each with its own way, size and pace. */
function sprayDots() {
	return Array.from({ length: 8 }, (_, index) => {
		const angle = (index / 8) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
		const distance = 14 + Math.random() * 8;
		return {
			"--p-end-scale": (0.4 + Math.random() * 0.4).toFixed(2),
			"--pdelay": `${Math.round(Math.random() * 40)}ms`,
			"--pdur": `${Math.round(520 + Math.random() * 160)}ms`,
			"--psize": (0.8 + Math.random() * 0.6).toFixed(2),
			"--px": `${(Math.cos(angle) * distance).toFixed(1)}px`,
			"--py": `${(Math.sin(angle) * distance).toFixed(1)}px`,
		} as React.CSSProperties;
	});
}

/**
 * The heart of a like button (transitions.dev like button): it fills, and
 * when the person likes it, it squeezes, springs back and sprays eight dots.
 * Taking a like back only empties it. A heart that loads already liked
 * stays still.
 */
export function LikeHeart({
	className,
	liked,
}: {
	className?: string;
	liked: boolean;
}) {
	const was = useRef(liked);
	const [burst, setBurst] = useState<{
		dots: React.CSSProperties[];
		key: number;
	} | null>(null);

	useEffect(() => {
		const turnedOn = liked && !was.current;
		was.current = liked;
		if (!turnedOn) {
			return;
		}
		setBurst((current) => ({
			dots: sprayDots(),
			key: (current?.key ?? 0) + 1,
		}));
		const done = window.setTimeout(() => setBurst(null), 800);
		return () => window.clearTimeout(done);
	}, [liked]);

	return (
		<span
			className="un-like-icon"
			data-pop={burst ? "" : undefined}
			key={burst?.key ?? 0}
		>
			<HeartIcon className={className} fill={liked ? "currentColor" : "none"} />
			{burst && (
				<span aria-hidden="true" className="un-like-particles" data-burst="">
					{burst.dots.map((style, index) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: dots of one burst
						<i key={index} style={style} />
					))}
				</span>
			)}
		</span>
	);
}
