"use client";

import { cn } from "@updatenight/ui/lib/utils";
import { Check, Copy } from "lucide-react";
import { useCopy } from "@/src/components/share/copy-link";

/**
 * Text to copy into an agent or a terminal: the text in a soft frame, with a
 * copy button at its top right that says when it copied. A long address breaks
 * anywhere, so it never makes the window around it wider than a phone.
 */
export function CopyBlock({
	className,
	label,
	mono = true,
	text,
}: {
	className?: string;
	/** What is copied, for the button's name (for example "Copy prompt"). */
	label: string;
	mono?: boolean;
	text: string;
}) {
	const { copied, copy } = useCopy(text);
	return (
		<div
			className={cn(
				"relative min-w-0 rounded-2xl bg-frame py-3 pr-12 pl-4 text-foreground",
				className
			)}
		>
			<pre
				className={cn(
					"max-h-48 overflow-auto whitespace-pre-wrap text-[13px] leading-5 [overflow-wrap:anywhere]",
					mono ? "font-mono" : "font-sans"
				)}
			>
				{text}
			</pre>
			<button
				aria-label={copied ? "Copied" : label}
				className="absolute top-2 right-2 flex size-8 cursor-pointer items-center justify-center rounded-full text-foreground/60 outline-none transition-colors hover:bg-frame-hover hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
				onClick={copy}
				type="button"
			>
				{copied ? (
					<Check aria-hidden="true" className="size-4" />
				) : (
					<Copy aria-hidden="true" className="size-4" />
				)}
			</button>
			<span aria-live="polite" className="sr-only">
				{copied ? "Copied" : ""}
			</span>
		</div>
	);
}
