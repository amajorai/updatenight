"use client";

import { useState } from "react";
import { toast } from "sonner";
import { twoStepErrorText } from "@/src/lib/two-step/passkey-browser";
import { signInAgain } from "@/src/lib/two-step/sign-in-again";

/** Signs out and leads back to `returnPath` after a new sign-in. */
export function SignInAgainButton({
	className,
	label = "Sign in again",
	returnPath,
}: {
	className: string;
	label?: string;
	returnPath: string;
}) {
	const [busy, setBusy] = useState(false);
	return (
		<button
			className={className}
			disabled={busy}
			onClick={async () => {
				setBusy(true);
				try {
					await signInAgain(returnPath);
				} catch (error) {
					setBusy(false);
					toast.error("You were not signed out", {
						description: twoStepErrorText(error),
					});
				}
			}}
			type="button"
		>
			{busy ? "Signing out…" : label}
		</button>
	);
}
