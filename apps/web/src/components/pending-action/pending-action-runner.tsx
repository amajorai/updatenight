"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { toast } from "sonner";
import { problemText } from "@/src/lib/api-error";
import { authClient } from "@/src/lib/auth-client";
import { isBarePage } from "@/src/lib/nav";
import {
	actionAskedHere,
	forgetAction,
	type PendingAction,
	peekAction,
	pendingStep,
	signInShown,
	takeAction,
} from "@/src/lib/pending-action";
import { pendingActionCopy } from "@/src/lib/pending-action-copy";
import { isOpenAction, offerOpen } from "@/src/lib/pending-open";
import { sessionUnread } from "@/src/lib/viewer-state";

/** Does it, and says so. The requests load only when there is one to do. */
async function finish(
	action: PendingAction,
	pathname: string,
	router: ReturnType<typeof useRouter>
) {
	if (isOpenAction(action)) {
		// The box on the page opens, and says so itself.
		offerOpen(action, pathname);
		return;
	}
	const copy = pendingActionCopy(action);
	try {
		const { runPendingAction } = await import("./run-pending-action");
		const result = await runPendingAction(action, () => router.refresh());
		if (result === "done") {
			toast.success(copy.done);
			return;
		}
		toast.error("Your plan has reached its save limit.", {
			action: { label: "See plans", onClick: () => router.push("/pricing") },
		});
	} catch (error) {
		toast.error(problemText(error, copy.failed));
	}
}

/**
 * Finishes what somebody pressed before they had an account, once, on the
 * page they pressed it on. It draws nothing; the rules are in pendingStep.
 */
export function PendingActionRunner() {
	const pathname = usePathname() ?? "/";
	const router = useRouter();
	const session = authClient.useSession();
	const unknown = session.isPending || sessionUnread(session);
	const signedIn = unknown ? null : Boolean(session.data?.user);

	useEffect(() => {
		if (isBarePage(pathname)) {
			signInShown();
		}
		const kept = peekAction();
		if (!kept) {
			return;
		}
		const step = pendingStep({
			asked: actionAskedHere(),
			kept,
			pathname,
			signedIn,
		});
		if (step === "drop") {
			forgetAction();
		} else if (step === "run") {
			const taken = takeAction();
			if (taken) {
				finish(taken.action, pathname, router);
			}
		}
	}, [pathname, router, signedIn]);

	return null;
}
