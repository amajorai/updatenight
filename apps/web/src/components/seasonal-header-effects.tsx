"use client";

import type { CSSProperties } from "react";
import { useEffect, useState } from "react";
import { currentSeason, type Season, seasonById } from "@/src/lib/seasons";

const COUNT = 30;

interface Particle {
	delay: number;
	drift: number;
	duration: number;
	emoji: string;
	left: number;
	opacity: number;
	size: number;
}

function pick(emoji: Season["emoji"]): string {
	if (typeof emoji === "string") {
		return emoji;
	}
	return emoji[Math.floor(Math.random() * emoji.length)] ?? "";
}

function makeParticles(season: Season): Particle[] {
	return Array.from({ length: COUNT }, () => {
		const duration = Math.random() * 3 + 2;
		return {
			emoji: pick(season.emoji),
			left: Math.random() * 100,
			size: Math.random() * (season.maxSize - season.minSize) + season.minSize,
			opacity: Math.random(),
			duration,
			// Start part way through, so the header is not empty on load.
			delay: -Math.random() * duration,
			drift: Math.random() * 100 - 50,
		};
	});
}

/**
 * Festive particles falling through the header on special dates, as in the
 * Backstage app's title bar: snow in December, red packets at Chinese New
 * Year, pumpkins in October. `?season=<id>` previews another season. Off when
 * the visitor asks for reduced motion.
 */
export function SeasonalHeaderEffects() {
	const [season, setSeason] = useState<Season | null>(null);
	const [particles, setParticles] = useState<Particle[]>([]);

	useEffect(() => {
		if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
			return;
		}
		const preview = new URLSearchParams(window.location.search).get("season");
		const active = seasonById(preview) ?? currentSeason();
		if (!active) {
			return;
		}
		setSeason(active);
		setParticles(makeParticles(active));
	}, []);

	if (!season) {
		return null;
	}

	return (
		<div
			aria-hidden="true"
			className="un-season"
			data-season={season.id}
			data-tinted={season.tinted ? "true" : undefined}
		>
			{particles.map((p, i) => (
				<span
					className="un-season-particle"
					// biome-ignore lint/suspicious/noArrayIndexKey: a fixed list made once on mount
					key={i}
					style={
						{
							left: `${p.left}%`,
							fontSize: `${p.size}px`,
							"--un-season-opacity": p.opacity,
							"--un-season-drift": `${p.drift}px`,
							animationDuration: `${p.duration}s`,
							animationDelay: `${p.delay}s`,
						} as CSSProperties
					}
				>
					{p.emoji}
				</span>
			))}
		</div>
	);
}
