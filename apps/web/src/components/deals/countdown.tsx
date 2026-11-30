"use client";

import { useEffect, useState } from "react";

function parts(ms: number) {
	const s = Math.max(0, Math.floor(ms / 1000));
	return [
		["d", Math.floor(s / 86_400)],
		["h", Math.floor((s % 86_400) / 3600)],
		["m", Math.floor((s % 3600) / 60)],
		["s", s % 60],
	] as const;
}

/**
 * Ticks down to the campaign's start (before it opens) or end (while it runs).
 * `initialNow` keeps server and client in step on the first paint.
 */
export function Countdown({
	endsAt,
	initialNow,
	startsAt,
}: {
	endsAt: string;
	initialNow: number;
	startsAt: string;
}) {
	const [now, setNow] = useState(initialNow);
	useEffect(() => {
		const offset = initialNow - Date.now();
		const id = setInterval(() => setNow(Date.now() + offset), 1000);
		return () => clearInterval(id);
	}, [initialNow]);

	const start = new Date(startsAt).getTime();
	const end = new Date(endsAt).getTime();
	const before = now < start;
	const over = now >= end;
	if (over) {
		return (
			<p className="font-medium text-[15px] text-white/70">
				This sale has ended. See you next year.
			</p>
		);
	}
	const label = before ? "Starts in" : "Ends in";
	return (
		<div
			aria-live="off"
			className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:gap-3"
		>
			<span className="flex items-center gap-2 whitespace-nowrap font-medium text-[13px] text-white/75">
				{before ? (
					<span className="size-2 rounded-full bg-white/50" />
				) : (
					<span className="un-deals-live-dot size-2 rounded-full bg-[oklch(0.85_0.18_152.9)]" />
				)}
				{before ? "Opens soon" : "Live now"}
				<span className="text-white/40">·</span>
				{label}
			</span>
			<span className="flex items-baseline gap-1">
				{parts((before ? start : end) - now).map(([unit, value]) => (
					<span
						className="inline-flex items-baseline rounded-lg bg-white/[0.09] px-2 py-1 ring-1 ring-white/10"
						key={unit}
					>
						<span className="un-display text-[20px] text-white leading-none">
							{String(value).padStart(2, "0")}
						</span>
						<span className="ml-0.5 font-medium text-[11px] text-white/50">
							{unit}
						</span>
					</span>
				))}
			</span>
		</div>
	);
}
