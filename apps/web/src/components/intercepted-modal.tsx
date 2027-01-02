"use client";

import { FLOAT_BOTTOM_PAD } from "@updatenight/ui/lib/floating-sheet";
import { cn } from "@updatenight/ui/lib/utils";
import { X } from "lucide-react";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useRef } from "react";

/**
 * The sheet an entry opens in when it is clicked from a list: almost the full
 * window, sliding up over the dimmed list, so closing it returns to the same
 * spot. Escape, the backdrop and the close button all go back, or call
 * `onClose` when the sheet was opened in place rather than by a route.
 */
export function InterceptedModal({
	children,
	label,
	onClose,
}: {
	children: ReactNode;
	label: string;
	/** Closes a sheet opened in place. Without it, closing goes back a page. */
	onClose?: () => void;
}) {
	const router = useRouter();
	// The latest way to close, so the Escape listener is added only once.
	const closeRef = useRef(onClose);
	closeRef.current = onClose;

	useEffect(() => {
		const handleKey = (e: KeyboardEvent) => {
			// A picture viewer or a menu open on the sheet takes Escape first.
			if (e.key === "Escape" && !e.defaultPrevented) {
				if (closeRef.current) {
					closeRef.current();
				} else {
					router.back();
				}
			}
		};
		document.addEventListener("keydown", handleKey);
		return () => document.removeEventListener("keydown", handleKey);
	}, [router]);

	const close = () => (onClose ? onClose() : router.back());

	return (
		<div
			className={cn(
				"fixed inset-0 z-50 flex items-end justify-center",
				FLOAT_BOTTOM_PAD
			)}
		>
			{/* biome-ignore lint/a11y/useKeyWithClickEvents: backdrop click-to-dismiss */}
			{/* biome-ignore lint/a11y/noNoninteractiveElementInteractions: backdrop click-to-dismiss */}
			{/* biome-ignore lint/a11y/noStaticElementInteractions: backdrop click-to-dismiss */}
			<div
				className="fade-in absolute inset-0 animate-in bg-black/50 duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:animate-none"
				onClick={close}
			/>
			<div
				aria-label={label}
				aria-modal="true"
				className="fade-in slide-in-from-bottom-10 relative z-10 h-[calc(100svh-1rem-env(safe-area-inset-bottom))] w-full max-w-[1280px] animate-in overflow-y-auto rounded-[28px] bg-background shadow-2xl duration-[450ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:animate-none sm:h-[calc(100svh-2.75rem-env(safe-area-inset-bottom))]"
				data-key-sheet=""
				role="dialog"
			>
				{/* No height of its own, so the page below starts at the top. */}
				<div className="sticky top-3 z-10 flex h-0 justify-end pr-3 sm:top-4 sm:pr-4">
					<button
						aria-label="Close"
						className="flex size-10 items-center justify-center rounded-full bg-frame text-foreground outline-none transition-colors hover:bg-frame-hover focus-visible:ring-2 focus-visible:ring-ring"
						onClick={close}
						type="button"
					>
						<X aria-hidden="true" className="size-[18px]" />
					</button>
				</div>
				{children}
			</div>
		</div>
	);
}
