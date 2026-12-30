"use client";

import { cn } from "@updatenight/ui/lib/utils";
import { Check, Copy, Link2 } from "lucide-react";
import { useState } from "react";
import { copyText } from "./copy-text";

const COPIED_MS = 1800;

/**
 * Copy text and show for a moment that it worked. `copied` stays false when
 * the browser refuses; copyText then shows the text to select instead.
 * `onCopy` only runs for a copy that worked.
 */
export function useCopy(text: string, onCopy?: () => void) {
	const [copied, setCopied] = useState(false);
	const copy = async () => {
		const worked = await copyText(text);
		setCopied(worked);
		if (worked) {
			onCopy?.();
			setTimeout(() => setCopied(false), COPIED_MS);
		}
		return worked;
	};
	return { copied, copy };
}

const SCHEME = /^https?:\/\/(www\.)?/;
const TRAILING_SLASH = /\/$/;
const shortUrl = (url: string) =>
	url.replace(SCHEME, "").replace(TRAILING_SLASH, "");

// Field and button colours by tone, at rest and once copied.
const FIELD = {
	night: {
		rest: "border-white/35 bg-white/[0.06] text-white",
		copied: "border-transparent bg-white text-[oklch(0.2_0.03_270)]",
	},
	page: {
		rest: "border-foreground/25 text-foreground",
		copied: "border-transparent bg-foreground text-background",
	},
} as const;
const BUTTON = {
	night: {
		rest: "bg-white text-[oklch(0.2_0.03_270)] hover:bg-white/90",
		copied: "bg-[oklch(0.2_0.03_270)]/10 text-[oklch(0.2_0.03_270)]",
	},
	page: {
		rest: "bg-foreground text-background hover:bg-foreground/85",
		copied: "bg-background/15 text-background",
	},
} as const;

/**
 * A link with a copy button. Copying turns the field dark and runs a short
 * accent line under the address. `size="lg"` is the big one on the referral page.
 */
export function CopyLink({
	url,
	onCopy,
	size = "md",
	label = "Copy link",
	tone = "page",
	className,
}: {
	url: string;
	onCopy?: () => void;
	size?: "md" | "lg";
	label?: string;
	/** "night" is for the dark referral hero, which stays dark in the light theme. */
	tone?: "page" | "night";
	className?: string;
}) {
	const { copied, copy } = useCopy(url, onCopy);
	const lg = size === "lg";
	return (
		<div
			className={cn(
				// It clips the sweep line, so in a scrolling column (the phone share
				// sheet) it could be squashed under the button's height: min-h-fit
				// keeps its height, min-w-0 lets a long address truncate instead of
				// pushing Copy out.
				"relative flex min-h-fit min-w-0 items-center gap-2 overflow-hidden border border-dashed transition-colors duration-200",
				lg ? "rounded-2xl py-2 pr-2 pl-4" : "rounded-xl py-1.5 pr-1.5 pl-3",
				FIELD[tone][copied ? "copied" : "rest"],
				className
			)}
			data-copied={copied}
		>
			<Link2
				aria-hidden="true"
				className={cn("shrink-0 opacity-45", lg ? "size-5" : "size-4")}
			/>
			<span
				className={cn(
					"min-w-0 flex-1 truncate font-medium",
					lg ? "text-[17px] tracking-tight" : "text-[13.5px]"
				)}
			>
				{shortUrl(url)}
			</span>
			<button
				aria-label={copied ? "Link copied" : label}
				className={cn(
					"inline-flex shrink-0 items-center gap-1.5 font-medium transition-colors",
					lg
						? "h-10 rounded-xl px-4 text-[14.5px]"
						: "h-8 rounded-lg px-3 text-[13px]",
					BUTTON[tone][copied ? "copied" : "rest"]
				)}
				onClick={copy}
				type="button"
			>
				{copied ? <Check className="size-4" /> : <Copy className="size-4" />}
				{copied ? "Copied" : "Copy"}
			</button>
			<span
				aria-hidden="true"
				className="un-copy-sweep pointer-events-none absolute inset-x-0 bottom-0 h-[3px]"
			/>
		</div>
	);
}
