"use client";

import type { SaveFailure } from "@/src/actions/save-actions";
import { pathHere, useAccountFirst } from "@/src/hooks/use-account-first";
import { type PendingAction, rememberAction } from "@/src/lib/pending-action";

/** Keeps a save that needs an account, so that it is made after signing in. */
export function useAccountToSave(entryId: string, name?: string) {
	const accountFirst = useAccountFirst();
	const pressed: PendingAction = { do: "save-entry", id: entryId, name };
	return {
		/** The panel's own sign-in link was pressed, if that is what it shows. */
		keepForSignIn: (error: SaveFailure | null) => {
			if (error === "sign-in") {
				rememberAction(pressed, pathHere(window.location));
			}
		},
		signUpFirst: () => accountFirst(pressed),
	};
}
