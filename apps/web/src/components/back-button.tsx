"use client";

import { ArrowLeft } from "lucide-react";
import { useRouter } from "next/navigation";

/**
 * Back where the reader came from, at the same spot of the feed when that is
 * where they were, or to `fallback` when they came straight in here.
 */
export function BackButton({ fallback }: { fallback: string }) {
	const router = useRouter();
	return (
		<button
			aria-label="Back"
			className="-ml-2 flex size-9 shrink-0 items-center justify-center rounded-full text-foreground/70 outline-none transition-colors hover:bg-frame hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
			onClick={() => {
				if (window.history.length > 1) {
					router.back();
					return;
				}
				router.push(fallback);
			}}
			type="button"
		>
			<ArrowLeft className="size-[18px]" />
		</button>
	);
}
