"use client";

import type { ShowcaseProject } from "@updatenight/types";
import { useEffect, useState } from "react";
import { apiGet } from "@/src/lib/api";
import type { DockPlace } from "./composer-model";
import type { ComposerContextValue } from "./composer-store";

/** How long to wait for the editor, which loads after the page. */
const FOCUS_TRIES = 40;
export const FOCUS_WAIT_MS = 75;

/**
 * Puts the cursor in the dock's box, at the end of its words, once it is
 * there: the editor loads after the page.
 */
export function focusField(box: HTMLElement | null) {
	let tries = 0;
	const attempt = () => {
		const field = box?.querySelector<HTMLElement>(
			"[contenteditable='true'], input[role='combobox']"
		);
		if (field) {
			if (field.contains(document.activeElement)) {
				return;
			}
			field.focus({ preventScroll: true });
			if (field.isContentEditable) {
				const selection = window.getSelection();
				selection?.selectAllChildren(field);
				selection?.collapseToEnd();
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
