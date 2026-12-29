"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { compactCount } from "@/src/lib/home-rail-data";

/**
 * A number whose digits rise in when it changes (transitions.dev number
 * pop-in): up when it grows, down when it shrinks, the last two digits a
 * beat behind. The first value shows still. Zero shows nothing, and the
 * first one after it rises in like any other change. From 1,000 the number is
 * short (1.2K), and it moves only when what it shows changes.
 */
export function RollingCount({
	className,
	value,
}: {
	className?: string;
	value: number;
}) {
	const shown = compactCount(value);
	const previous = useRef({ shown, value });
	const [run, setRun] = useState<{ dir: "up" | "down"; key: number } | null>(
		null
	);

	// Before the paint, so the new number never shows still for a frame first.
	useLayoutEffect(() => {
		const before = previous.current;
		previous.current = { shown, value };
		if (shown === before.shown) {
			return;
		}
		const dir = value > before.value ? "up" : "down";
		setRun((current) => ({ dir, key: (current?.key ?? 0) + 1 }));
	}, [shown, value]);

	if (value === 0) {
		return null;
	}
	const digits = shown.split("");
	return (
		<span
			className={`un-digits inline-flex tabular-nums ${className ?? ""}`}
			data-animating={run ? "" : undefined}
			data-dir={run?.dir}
			// A new key remounts the digits, so the animation plays again.
			key={run?.key ?? 0}
		>
			{digits.map((digit, index) => {
				const fromEnd = digits.length - index;
				return (
					<span
						className="un-digit"
						data-stagger={
							fromEnd <= 2 && digits.length > 1 ? 3 - fromEnd : undefined
						}
						// biome-ignore lint/suspicious/noArrayIndexKey: a digit is its place
						key={index}
					>
						{digit}
					</span>
				);
			})}
		</span>
	);
}
