"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";

/** One brand colour as a big fill. Tapping it copies the hex code. */
export function ColourSwatch({
	hex,
	name,
	rgb,
	role,
	text,
}: {
	hex: string;
	name: string;
	rgb: string;
	role: string;
	text: string;
}) {
	const [copied, setCopied] = useState(false);

	const copy = async () => {
		try {
			await navigator.clipboard.writeText(hex);
		} catch {
			// Clipboard can be blocked; the code is still on screen to read.
		}
		setCopied(true);
		setTimeout(() => setCopied(false), 1600);
	};

	return (
		<button
			aria-label={`Copy ${name}, ${hex}`}
			className="group flex aspect-[4/5] w-full cursor-pointer flex-col justify-between rounded-3xl p-5 text-left outline-none transition-transform duration-300 hover:-translate-y-1 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:p-6"
			onClick={copy}
			style={{ backgroundColor: hex, color: text }}
			type="button"
		>
			<span className="flex items-start justify-between gap-3">
				<span className="font-medium text-[28px] leading-none tracking-[-0.035em] sm:text-[32px]">
					{name}
				</span>
				<span
					aria-hidden="true"
					className="mt-1 inline-flex size-8 items-center justify-center rounded-full opacity-60 transition-opacity group-hover:opacity-100"
					style={{ backgroundColor: `${text}1a` }}
				>
					{copied ? <Check className="size-4" /> : <Copy className="size-4" />}
				</span>
			</span>
			<span className="block">
				<span className="block font-medium text-[15px] tabular-nums">
					{copied ? "Copied" : hex}
				</span>
				<span className="mt-0.5 block text-[13px] tabular-nums opacity-60">
					RGB {rgb}
				</span>
				<span className="mt-3 block min-h-[2.75em] text-[13px] leading-snug opacity-75">
					{role}
				</span>
			</span>
		</button>
	);
}
