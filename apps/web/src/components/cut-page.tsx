"use client";

import { useEffect, useState } from "react";
import { isReloadHeld } from "@/src/components/fresh-build";
import {
	cutPageStep,
	hasText,
	isCutPageError,
	type TextField,
} from "@/src/lib/fresh/cut-page";
import { useOnline } from "@/src/lib/offline/use-online";

/** How long until the page is looked at again while it has to wait. */
const LOOK_AGAIN_MS = 1000;

/**
 * Browsers without the Navigation API do not say that the reader is on the
 * way to another site, and drop the page's data then: the wait keeps a reload
 * from winning over the page they asked for (stale-code-guard.ts).
 */
const UNSURE_MS = 5000;

const FIELDS =
	"input, textarea, [contenteditable]:not([contenteditable=false])";

function hasTypedText(): boolean {
	return [...document.querySelectorAll(FIELDS)].some((field) =>
		hasText(field as TextField)
	);
}

/** What the stale-code guard knows, which listens from the page's start. */
function isLeaving(): boolean {
	return (window as { unLeaving?: () => boolean }).unLeaving?.() ?? false;
}

/**
 * For an error screen. A page that was cut short on its way loads again by
 * itself, once; `loadingAgain` is true until then. Retry loads it in full
 * too: what is missing was never received, so drawing it again cannot help.
 * Every other error keeps `reset`. `retry` returns whether the page loads.
 */
export function useCutPage(
	error: unknown,
	reset: () => void
): { loadingAgain: boolean; retry: () => boolean } {
	const cut = isCutPageError(error);
	const online = useOnline();
	const [given, setGiven] = useState(false);

	useEffect(() => {
		if (!cut) {
			return;
		}
		let timer: ReturnType<typeof setTimeout>;
		const look = () => {
			const step = cutPageStep({
				address: window.location.pathname + window.location.search,
				held: isReloadHeld(),
				leaving: isLeaving(),
				marks: () => window.sessionStorage,
				now: Date.now(),
				online: navigator.onLine,
				typed: hasTypedText(),
			});
			if (step === "reload") {
				window.location.reload();
			} else if (step === "wait") {
				timer = setTimeout(look, LOOK_AGAIN_MS);
			} else {
				setGiven(true);
			}
		};
		timer = setTimeout(look, "navigation" in window ? 0 : UNSURE_MS);
		return () => clearTimeout(timer);
	}, [cut]);

	return {
		loadingAgain: cut && online && !given,
		retry: () => {
			const loads = cut && !hasTypedText();
			if (loads) {
				window.location.reload();
			} else {
				reset();
			}
			return loads;
		},
	};
}

/** In place of the error screen while the page loads again. */
export function LoadingAgain() {
	return (
		<p
			className="py-24 text-center text-[14.5px] text-foreground/60"
			role="status"
		>
			The connection dropped. Loading the page again.
		</p>
	);
}
