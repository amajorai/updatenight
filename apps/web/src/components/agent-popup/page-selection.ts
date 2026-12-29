"use client";

import { useEffect, useSyncExternalStore } from "react";
import { quoteText } from "./page-context";

/**
 * The text selected on the page, kept while the member moves to the chat:
 * a click on the launcher or in the chat's field clears the browser's own
 * selection. Text of the agent itself and of fields is never offered.
 */

const AGENT = ".un-agent-launcher, .un-agent-panel, .un-agent-surface";
const NOT_OFFERED = `${AGENT}, input, textarea, [contenteditable="true"]`;
/** A drag fires many selection changes; the last one counts. */
const SETTLE_MS = 150;

let selected = "";
const listeners = new Set<() => void>();

function setSelected(next: string) {
	if (next === selected) {
		return;
	}
	selected = next;
	for (const listener of listeners) {
		listener();
	}
}

export function clearPageSelection() {
	setSelected("");
}

function elementOf(node: Node | null): Element | null {
	return node instanceof Element ? node : (node?.parentElement ?? null);
}

/** Watches the page's selection while the launcher is on screen. */
export function usePageSelectionWatch(active: boolean) {
	useEffect(() => {
		if (!active) {
			return;
		}
		let timer: ReturnType<typeof setTimeout> | undefined;
		let inAgent = false;
		const read = () => {
			const selection = window.getSelection();
			if (!selection || inAgent) {
				return;
			}
			const ends = [selection.anchorNode, selection.focusNode].map(elementOf);
			if (ends.some((end) => end?.closest(AGENT))) {
				return;
			}
			setSelected(
				selection.isCollapsed || ends.some((end) => end?.closest(NOT_OFFERED))
					? ""
					: quoteText(selection.toString())
			);
		};
		const onChange = () => {
			clearTimeout(timer);
			timer = setTimeout(read, SETTLE_MS);
		};
		const onPointerDown = (event: PointerEvent) => {
			inAgent =
				event.target instanceof Element && event.target.closest(AGENT) !== null;
		};
		document.addEventListener("pointerdown", onPointerDown, true);
		document.addEventListener("selectionchange", onChange);
		return () => {
			clearTimeout(timer);
			document.removeEventListener("pointerdown", onPointerDown, true);
			document.removeEventListener("selectionchange", onChange);
			setSelected("");
		};
	}, [active]);
}

function subscribe(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

export function usePageSelection(): string {
	return useSyncExternalStore(
		subscribe,
		() => selected,
		() => ""
	);
}
