"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
	type ConfirmState,
	ConfirmView,
} from "@/src/components/newsletter/confirm-view";
import { useEmailToken } from "@/src/components/newsletter/use-token-load";
import { confirmSubscription } from "@/src/lib/newsletter";

/**
 * Holds the token of the email link and sends the one post that confirms.
 * What each step shows is in confirm-view.tsx.
 */
export function ConfirmForm() {
	const token = useEmailToken();
	const [state, setState] = useState<ConfirmState>(
		token ? { step: "waiting" } : { step: "no-link" }
	);
	const posted = useRef(false);

	const confirm = useCallback(async () => {
		posted.current = true;
		setState({ step: "confirming" });
		const result = await confirmSubscription(token);
		if (result.ok) {
			setState({ step: "done", email: result.data.email });
			return;
		}
		switch (result.reason) {
			case "invalid":
			case "expired":
			case "unavailable":
				setState({ step: result.reason });
				return;
			default:
				setState({ step: "error" });
		}
	}, [token]);

	// Mail scanners open links, some in a browser that runs scripts in a tab
	// nobody looks at. The post waits until the page is visible, and goes
	// out once.
	useEffect(() => {
		if (!token || posted.current) {
			return;
		}
		if (document.visibilityState === "visible") {
			confirm();
			return;
		}
		function onVisible() {
			if (document.visibilityState === "visible" && !posted.current) {
				confirm();
			}
		}
		document.addEventListener("visibilitychange", onVisible);
		return () => document.removeEventListener("visibilitychange", onVisible);
	}, [token, confirm]);

	return <ConfirmView onConfirm={confirm} state={state} />;
}
