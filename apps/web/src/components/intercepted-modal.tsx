"use client";

import { X } from "lucide-react";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect } from "react";

/**
 * The sheet an entry opens in when it is clicked from a list: almost the full
 * window, sliding up over the dimmed list, so closing it returns to the same
 * spot. Escape, the backdrop and the close button all go back.
 */
export function InterceptedModal({
	children,
	label,
}: {
	children: ReactNode;
	label: string;
}) {
	const router = useRouter();

	useEffect(() => {
		const handleKey = (e: KeyboardEvent) => {
			if (e.key === "Escape") {
				router.back();
			}
		};
		document.addEventListener("keydown", handleKey);
		return () => document.removeEventListener("keydown", handleKey);
	}, [router]);

	return (
		<div className="fixed inset-0 z-50 flex items-end justify-center">
			{/* biome-ignore lint/a11y/useKeyWithClickEvents: backdrop click-to-dismiss */}
			{/* biome-ignore lint/a11y/noNoninteractiveElementInteractions: backdrop click-to-dismiss */}
			{/* biome-ignore lint/a11y/noStaticElementInteractions: backdrop click-to-dismiss */}
			<div
				className="fade-in absolute inset-0 animate-in bg-black/50 duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:animate-none"
				onClick={() => router.back()}
			/>
			<div
				aria-label={label}
				aria-modal="true"
				className="fade-in slide-in-from-bottom-10 relative z-10 h-[calc(100svh-1rem)] w-full max-w-[1280px] animate-in overflow-y-auto rounded-t-[28px] bg-background shadow-2xl duration-[450ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:animate-none sm:h-[calc(100svh-2rem)]"
				role="dialog"
			>
				{/* No height of its own, so the page below starts at the top. */}
				<div className="sticky top-3 z-10 flex h-0 justify-end pr-3 sm:top-4 sm:pr-4">
					<button
						aria-label="Close"
						className="flex size-10 items-center justify-center rounded-full bg-frame text-foreground outline-none transition-colors hover:bg-frame-hover focus-visible:ring-2 focus-visible:ring-ring"
						onClick={() => router.back()}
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
