"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { COMPOSE_EVENT, COMPOSE_ID } from "@/src/lib/compose-events";
import { useShortcuts } from "@/src/lib/shortcuts/use-shortcuts";
import {
	loginHref,
	REPLY_EVENT,
	replyRequestOf,
} from "../community/thread/thread-model";
import type { ComposerViewer, DockMode, DockPlace } from "./composer-model";
import { composerStore } from "./composer-store";
import type { DraftReplyTo } from "./drafts";

/**
 * What brings the dock up from elsewhere on the page: the rail's Post button
 * and the welcome banner, a reply button in the thread, and its shortcut,
 * "/".
 */
export function useDockCalls({
	draft,
	openIn,
	place,
	returnTo,
	viewer,
}: {
	draft: { setReplyTo: (to: DraftReplyTo | null) => void };
	openIn: (mode: DockMode) => void;
	place: DockPlace;
	returnTo: string;
	viewer: ComposerViewer | null;
}) {
	const router = useRouter();
	const latest = useRef({ draft, openIn, place, returnTo, router, viewer });
	latest.current = { draft, openIn, place, returnTo, router, viewer };
	useEffect(() => {
		const compose = () => latest.current.openIn("post");
		const reply = (event: Event) => {
			const { place: here, returnTo: back, viewer: who } = latest.current;
			if (!who) {
				latest.current.router.push(loginHref(back));
				return;
			}
			const request = replyRequestOf(event);
			const isDefault =
				request === null ||
				(here.kind === "post" && request.id === here.focused.id);
			latest.current.draft.setReplyTo(isDefault ? null : request);
			latest.current.openIn("post");
		};
		if (window.location.hash === `#${COMPOSE_ID}`) {
			compose();
		}
		window.addEventListener(COMPOSE_EVENT, compose);
		window.addEventListener(REPLY_EVENT, reply);
		return () => {
			window.removeEventListener(COMPOSE_EVENT, compose);
			window.removeEventListener(REPLY_EVENT, reply);
		};
	}, []);
	useShortcuts({
		bar: () => {
			const now = composerStore.getState().mode;
			openIn(viewer && now !== "search" ? "post" : "search");
		},
		// The box handles these itself (post-editor.tsx, floating-composer.tsx).
		"composer.mode": {},
		"composer.send": viewer !== null && {},
		"composer.size": viewer !== null && {},
	});
}
