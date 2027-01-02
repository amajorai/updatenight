"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

import { BUILD_ID } from "@/src/lib/fresh/build-id";
import { type BuildWatch, watchBuild } from "@/src/lib/fresh/build-watch";
import { isEditable } from "@/src/lib/fresh/fresh-build";
import { type Field, trackUnsavedInput } from "@/src/lib/fresh/unsaved-input";

// Keeps an open page on the deployed build: connects the build check
// (src/lib/fresh/build-watch.ts) to the page's focus, tab, input and
// screen changes. Code of a build that is gone is the stale-code guard's
// (src/lib/fresh/stale-code-guard.ts, an inline script in app/layout.tsx).
//
// Off in development, where the dev server reloads by itself.

/** Screens that hold off a reload (an answer still streaming), by count. */
let holds = 0;

/**
 * Keeps a waiting reload off while `held` is true: an answer still streaming,
 * a form being sent.
 */
export function useQuietReloadHold(held: boolean): void {
	useEffect(() => {
		if (!held) {
			return;
		}
		holds += 1;
		return () => {
			holds -= 1;
		};
	}, [held]);
}

/** Whether a screen holds off a reload now. */
export function isReloadHeld(): boolean {
	return holds > 0;
}

/** What the reader does that means the tab is in use. */
const INPUT_EVENTS = ["keydown", "pointerdown", "wheel", "touchstart"] as const;

/** The form field an event came from, or null. */
function fieldOf(target: EventTarget | null): (Element & Field) | null {
	return target instanceof Element && isEditable(target as HTMLElement)
		? (target as Element & Field)
		: null;
}

export function FreshBuild() {
	const pathname = usePathname();
	const watch = useRef<BuildWatch | null>(null);
	const lastPath = useRef(pathname);

	useEffect(() => {
		if (process.env.NODE_ENV !== "production") {
			return;
		}
		const worker =
			"serviceWorker" in navigator ? navigator.serviceWorker : null;
		const fields = trackUnsavedInput();
		const watching = watchBuild(
			{
				build: BUILD_ID,
				deployed: () =>
					fetch("/version.json", { cache: "no-store" }).then((response) =>
						response.ok ? response.json() : null
					),
				editing: () => isEditable(document.activeElement as HTMLElement | null),
				held: () => holds > 0,
				hidden: () => document.visibilityState === "hidden",
				marks: window.sessionStorage,
				now: () => Date.now(),
				reload: () => window.location.reload(),
				unsaved: () => fields.unsaved(),
			},
			Boolean(worker?.controller)
		);
		watch.current = watching;

		const onInput = () => watching.input();
		const onFocus = () => {
			watching.check();
		};
		const onVisibility = () => {
			if (document.visibilityState === "visible") {
				watching.check();
			} else {
				watching.hidden();
			}
		};
		const onFieldFocus = (event: FocusEvent) => {
			const field = fieldOf(event.target);
			if (field) {
				fields.focus(field);
			}
		};
		const onFieldInput = (event: Event) => {
			const field = fieldOf(event.target);
			if (field) {
				fields.input(field);
			}
		};
		const onSubmit = (event: SubmitEvent) => {
			if (event.target instanceof HTMLFormElement) {
				fields.sent(
					[...event.target.elements].filter(
						(element): element is Element & Field => fieldOf(element) !== null
					)
				);
			}
		};

		for (const type of INPUT_EVENTS) {
			window.addEventListener(type, onInput, { capture: true, passive: true });
		}
		window.addEventListener("focus", onFocus);
		document.addEventListener("visibilitychange", onVisibility);
		document.addEventListener("focusin", onFieldFocus, true);
		document.addEventListener("input", onFieldInput, true);
		document.addEventListener("submit", onSubmit, true);
		return () => {
			for (const type of INPUT_EVENTS) {
				window.removeEventListener(type, onInput, { capture: true });
			}
			window.removeEventListener("focus", onFocus);
			document.removeEventListener("visibilitychange", onVisibility);
			document.removeEventListener("focusin", onFieldFocus, true);
			document.removeEventListener("input", onFieldInput, true);
			document.removeEventListener("submit", onSubmit, true);
			watching.stop();
			watch.current = null;
		};
	}, []);

	// Another screen: the new build loads it in full instead of in place.
	useEffect(() => {
		if (lastPath.current === pathname) {
			return;
		}
		lastPath.current = pathname;
		watch.current?.navigated();
	}, [pathname]);

	return null;
}
