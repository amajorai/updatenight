"use client";

import { useCopy } from "@updatenight/ui/components/copy-text";
import { cn } from "@updatenight/ui/lib/utils";
import { Check, Copy, Link2 } from "lucide-react";

export { useCopy } from "@updatenight/ui/components/copy-text";

const SCHEME = /^https?:\/\/(www\.)?/;
const TRAILING_SLASH = /\/$/;
const shortUrl = (url: string) =>
	url.replace(SCHEME, "").replace(TRAILING_SLASH, "");

// Field and button colours by tone, at rest and once copied.
const FIELD = {
	night: {
		rest: "bg-white/[0.14] text-white",
		copied: "bg-white text-[oklch(0.2_0.03_270)]",
	},
	page: {
		rest: "bg-foreground/[0.06] text-foreground",
		copied: "bg-foreground text-background",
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
				// It clips the sweep line with overflow-clip: with overflow-hidden the
				// scrolling column of the phone share sheet made it lower than its
				// button, and the networks came up over it. min-w-0 lets a long
				// address truncate instead of pushing Copy out.
				"relative flex min-w-0 shrink-0 items-center gap-2 overflow-clip transition-colors duration-200",
				lg
					? "min-h-14 rounded-2xl py-2 pr-2 pl-4"
					: "min-h-11 rounded-xl py-1.5 pr-1.5 pl-3",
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
						? "h-10 rounded-xl px-4 text-[14.5px] pointer-coarse:h-11"
						: "h-8 rounded-lg px-3 text-[13px] pointer-coarse:h-11",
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
