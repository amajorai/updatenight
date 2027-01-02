"use client";

import type { ShowcaseProject } from "@updatenight/types";
import type { FocusEvent, RefObject } from "react";
import { useEffect, useRef, useState } from "react";
import { apiGet } from "@/src/lib/api";
import { KEYBOARD_MIN_INSET, keyboardInset } from "../community/reply-float";
import { type Cursor, placeCursor } from "./composer-cursor";
import type { DockMode, DockPlace } from "./composer-model";
import type { ComposerContextValue } from "./composer-store";

/** How long to wait for the editor, which loads after the page. */
const FOCUS_TRIES = 40;
export const FOCUS_WAIT_MS = 75;
/** How long after a press inside the dock a lost focus counts as that press. */
const PRESS_WAIT_MS = 400;
/** The open dock never gets shorter than this for the keyboard: tabs, a line and Post. */
const KEYBOARD_CAP_MIN = 220;
/** Room kept free above the open dock while the keyboard is up. */
const KEYBOARD_CAP_GAP = 16;

/**
 * The tallest the open dock may be while the on-screen keyboard is up: half
 * the room left above the keyboard, so the box and Post stay in view (a phone
 * that does not shrink the page for its keyboard keeps `dvh` at the full
 * screen). Null with no keyboard up, for the stylesheet's half-screen cap.
 */
export function useKeyboardCap(): number | null {
	const [cap, setCap] = useState<number | null>(null);
	useEffect(() => {
		const viewport = window.visualViewport;
		if (!viewport) {
			return;
		}
		const read = () => {
			const covered = keyboardInset({
				layoutHeight: window.innerHeight,
				viewportHeight: viewport.height,
				viewportOffsetTop: viewport.offsetTop,
			});
			const room = viewport.height;
			setCap(
				covered >= KEYBOARD_MIN_INSET
					? Math.min(
							room - KEYBOARD_CAP_GAP,
							Math.max(KEYBOARD_CAP_MIN, Math.round(room / 2))
						)
					: null
			);
		};
		read();
		viewport.addEventListener("resize", read);
		viewport.addEventListener("scroll", read);
		return () => {
			viewport.removeEventListener("resize", read);
			viewport.removeEventListener("scroll", read);
		};
	}, []);
	return cap;
}

/**
 * Puts the cursor in the composer's box, at the end of its words or back where
 * it was, once the box is on the page: the editor loads after the page, and
 * the dialog opens a moment after the press.
 */
export function focusField(
	box: HTMLElement | null,
	cursor: Cursor | null = null
) {
	let tries = 0;
	const attempt = () => {
		const field = box?.querySelector<HTMLElement>(
			"[contenteditable='true'], input[role='combobox'], textarea[data-ask]"
		);
		if (field?.isConnected) {
			if (field.contains(document.activeElement)) {
				return;
			}
			field.focus({ preventScroll: true });
			if (field.isContentEditable) {
				placeCursor(field, cursor);
			}
		} else if (tries < FOCUS_TRIES) {
			tries += 1;
			window.setTimeout(attempt, FOCUS_WAIT_MS);
		}
	};
	// After React has drawn the box of the new mode.
	window.setTimeout(attempt, 0);
}

/** The viewer's projects, for the project pill of a new post. */
export function useOwnProjects(wanted: boolean, given?: ShowcaseProject[]) {
	const [projects, setProjects] = useState<ShowcaseProject[] | null>(
		given ?? null
	);
	useEffect(() => {
		if (projects !== null || !wanted) {
			return;
		}
		let live = true;
		apiGet<{ projects?: ShowcaseProject[] }>("/api/community/profile/self")
			.then((result) => {
				if (live) {
					setProjects(result.projects ?? []);
				}
			})
			.catch(() => {
				if (live) {
					setProjects([]);
				}
			});
		return () => {
			live = false;
		};
	}, [projects, wanted]);
	return projects ?? [];
}

/** What the AI chat is told about the place of the dock. */
export function composerContextOf(place: DockPlace): ComposerContextValue {
	const postId = place.kind === "post" ? place.focused.id : null;
	return {
		kind: place.kind,
		postId,
		threadId: postId,
		title: place.kind === "item" ? place.label : null,
	};
}

/** Nothing written, searched for, asked or being sent: the dock may fold. */
export function isIdle({
	form,
	mode,
	query,
	question,
}: {
	form: { saving: boolean; started: boolean };
	mode: DockMode;
	query: string;
	question: string;
}): boolean {
	if (mode === "post") {
		return !(form.started || form.saving);
	}
	return (mode === "search" ? query : question).trim() === "";
}

/**
 * What the dock does when the focus leaves it: `onLeave` every time, and
 * `onFold` when it is idle, so it goes back to the short pill. Checked a
 * moment later: switching tabs swaps the box, and the focus is on its way to
 * the new one.
 */
export function useLeaveDock({
	choosing,
	folds,
	idle,
	inside,
	onFold,
	onLeave,
	onPressed,
	stays,
}: {
	/** The list of choices open outside the dock, if any. */
	choosing: RefObject<string | null>;
	/** Whether this dock grows and folds; a visitor's dock does not. */
	folds: boolean;
	idle: boolean;
	/** Whether an element is in the composer, in the dock or in the dialog. */
	inside: (target: EventTarget | null) => boolean;
	onFold: () => void;
	onLeave: () => void;
	/** The composer's own surface was pressed, between its controls. */
	onPressed: () => void;
	/** In the dialog it stays as it is until someone closes it. */
	stays: boolean;
}) {
	const now = { folds, idle, inside, onFold, onLeave, onPressed, stays };
	const latest = useRef(now);
	latest.current = now;
	// The last press inside the dock, to tell a press on its own surface from
	// the focus going elsewhere.
	const pressedAt = useRef(Number.NEGATIVE_INFINITY);

	function onBlur(event: FocusEvent<HTMLDivElement>) {
		const to = event.relatedTarget;
		if (inside(to)) {
			return;
		}
		const from = event.target;
		window.setTimeout(() => {
			// Still inside, or in a list of choices that sits outside the dock.
			if (
				latest.current.inside(document.activeElement) ||
				choosing.current !== null
			) {
				return;
			}
			// A press on the dock's own surface, between its controls: the
			// cursor goes back to the box.
			const { folds } = latest.current;
			if (folds && performance.now() - pressedAt.current < PRESS_WAIT_MS) {
				latest.current.onPressed();
				return;
			}
			if (latest.current.stays) {
				return;
			}
			latest.current.onLeave();
			// Not when the pill or an old editor was taken away with the focus
			// in it: then nobody left.
			if (folds && from.isConnected && latest.current.idle) {
				latest.current.onFold();
			}
		}, FOCUS_WAIT_MS * 2);
	}

	return {
		onBlur,
		onPointerDownCapture: () => {
			pressedAt.current = performance.now();
		},
	};
}
