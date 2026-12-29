"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { COMPOSE_EVENT, COMPOSE_ID } from "@/src/lib/compose-events";
import {
	loginHref,
	REPLY_EVENT,
	replyRequestOf,
} from "../community/thread/thread-model";
import {
	type ComposerViewer,
	type DockMode,
	type DockPlace,
	isTypingTarget,
} from "./composer-model";
import { composerStore } from "./composer-store";
import type { DraftReplyTo } from "./drafts";

/**
 * What brings the dock up from elsewhere on the page: the rail's Post button
 * and the welcome banner, a reply button in the thread, and "/" anywhere
 * outside a field.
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
		const slash = (event: globalThis.KeyboardEvent) => {
			if (
				event.key !== "/" ||
				event.metaKey ||
				event.ctrlKey ||
				event.altKey ||
				event.defaultPrevented ||
				isTypingTarget(event.target as HTMLElement | null)
			) {
				return;
			}
			event.preventDefault();
			const now = composerStore.getState().mode;
			latest.current.openIn(
				latest.current.viewer && now !== "search" ? "post" : "search"
			);
		};
		if (window.location.hash === `#${COMPOSE_ID}`) {
			compose();
		}
		window.addEventListener(COMPOSE_EVENT, compose);
		window.addEventListener(REPLY_EVENT, reply);
		window.addEventListener("keydown", slash);
		return () => {
			window.removeEventListener(COMPOSE_EVENT, compose);
			window.removeEventListener(REPLY_EVENT, reply);
			window.removeEventListener("keydown", slash);
		};
	}, []);
}
