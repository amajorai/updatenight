"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { signUpHref } from "@/src/components/community/thread/thread-model";
import { rememberAction } from "@/src/lib/pending-action";
import { pendingActionCopy } from "@/src/lib/pending-action-copy";
import {
	type OpenAction,
	takeOpen,
	useOpenOffer,
} from "@/src/lib/pending-open";
import {
	type ComposerViewer,
	type DockMode,
	type DockPlace,
	isReplyPlace,
} from "./composer-model";
import type { DraftReplyTo } from "./drafts";

type WriteAction = Extract<OpenAction, { do: "post" | "reply" | "write" }>;

/** Whether the dock of this place is the one the action asked for. */
export function isForDock(place: DockPlace, action: OpenAction): boolean {
	return (
		action.do === "write" ||
		action.do === (isReplyPlace(place) ? "reply" : "post")
	);
}

/** The dock's sign-up link, which keeps what the person came to write. */
export function signUpToWrite(place: DockPlace, returnTo: string) {
	return {
		onSignUp: () =>
			rememberAction(
				isReplyPlace(place) ? { do: "reply", to: null } : { do: "post" },
				returnTo
			),
		signUpHref: signUpHref(returnTo),
	};
}

/**
 * Opens the dock for somebody who pressed Post or Reply before they had an
 * account, now that they do, with the reply they picked.
 */
export function useSignedUpCall({
	draft,
	openIn,
	place,
	viewer,
}: {
	draft: {
		ready: boolean;
		setReplyTo: (to: DraftReplyTo | null) => void;
	};
	openIn: (mode: DockMode) => void;
	place: DockPlace;
	viewer: ComposerViewer | null;
}) {
	const offered = useOpenOffer();
	const pathname = usePathname() ?? "/";
	const latest = useRef({ draft, openIn, place });
	latest.current = { draft, openIn, place };
	// Not before the draft is back, which would take the picked reply away.
	const ready = offered && viewer !== null && draft.ready;
	useEffect(() => {
		if (!ready) {
			return;
		}
		const { draft: box, openIn: open, place: here } = latest.current;
		const action = takeOpen(
			(one): one is WriteAction => isForDock(here, one),
			pathname
		);
		if (!action) {
			return;
		}
		if (action.do === "reply" && action.to) {
			const isDefault =
				here.kind === "post" && action.to.id === here.focused.id;
			box.setReplyTo(isDefault ? null : action.to);
		}
		open("post");
		toast.success(pendingActionCopy(action).done);
	}, [pathname, ready]);
}
