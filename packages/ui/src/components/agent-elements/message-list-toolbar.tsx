"use client";

import { cn } from "@updatenight/ui/lib/utils";
import { CheckIcon, CopyIcon } from "lucide-react";
import { useRef, useState } from "react";

function CopyButton({
	text,
	onCopied,
}: {
	text: string;
	onCopied?: () => void;
}) {
	const [copied, setCopied] = useState(false);
	const copiedTimerRef = useRef<number | null>(null);

	const handleCopy = () => {
		navigator.clipboard.writeText(text);
		setCopied(true);
		if (copiedTimerRef.current) {
			window.clearTimeout(copiedTimerRef.current);
		}
		copiedTimerRef.current = window.setTimeout(() => {
			setCopied(false);
			copiedTimerRef.current = null;
		}, 2000);
		onCopied?.();
	};

	return (
		<button
			aria-label={copied ? "Copied" : "Copy"}
			className={cn(
				"flex size-6 items-center justify-center rounded-md outline-none transition-[background-color,opacity,transform] duration-150 ease-out focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.97]",
				"bg-transparent opacity-50 hover:bg-an-foreground/10 hover:opacity-100"
			)}
			onClick={handleCopy}
			onMouseDown={(event) => event.stopPropagation()}
			onPointerDown={(event) => {
				event.stopPropagation();
			}}
			type="button"
		>
			<div className="relative h-3.5 w-3.5">
				<CopyIcon
					className={cn(
						"absolute inset-0 h-3.5 w-3.5 text-an-foreground-muted transition-[opacity,transform] duration-150 ease-out",
						copied ? "scale-50 opacity-0" : "scale-100 opacity-100"
					)}
				/>
				<CheckIcon
					className={cn(
						"absolute inset-0 h-3.5 w-3.5 text-an-foreground-muted transition-[opacity,transform] duration-150 ease-out",
						copied ? "scale-100 opacity-100" : "scale-50 opacity-0"
					)}
				/>
			</div>
		</button>
	);
}

export function MessageToolbar({
	text,
	timestamp,
	heightClass,
	hoverClass,
	isVisible,
	alignClass,
	onCopied,
}: {
	text?: string;
	timestamp?: string;
	heightClass: string;
	hoverClass: string;
	isVisible: boolean;
	alignClass: string;
	onCopied?: () => void;
}) {
	return (
		// biome-ignore lint/a11y/noNoninteractiveElementInteractions: toolbar uses pointer events only to stop propagation, not for interaction
		<div
			aria-label="Message actions"
			className={cn(
				"pointer-events-none flex items-center gap-1 pt-1 text-an-foreground-muted/70 text-xs opacity-0 transition-opacity duration-100",
				"focus-within:pointer-events-auto focus-within:opacity-100",
				// No hover on touch screens: the actions always show there.
				"pointer-coarse:pointer-events-auto pointer-coarse:opacity-100",
				heightClass,
				alignClass,
				hoverClass,
				isVisible && "pointer-events-auto opacity-100"
			)}
			onMouseDown={(event) => event.stopPropagation()}
			onPointerDown={(event) => event.stopPropagation()}
			role="toolbar"
		>
			{timestamp && <span>{timestamp}</span>}
			{text && <CopyButton onCopied={onCopied} text={text} />}
		</div>
	);
}
