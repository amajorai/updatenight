"use client";

import { GithubMark } from "@updatenight/icons/github";
import { Button } from "@updatenight/ui/components/button";
import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";
import { usePageRestored } from "@/src/hooks/use-page-restored";
import { authClient } from "@/src/lib/auth-client";
import { authRequestError, PROVIDER_PARAM } from "@/src/lib/auth-errors";
import { connectionMessage } from "@/src/lib/offline/online";
import { requireConnection } from "@/src/lib/offline/use-online";

/** "Continue with GitHub" on the login and signup pages. */
export function GitHubSignInButton({
	errorMessage,
	errorPage,
	online,
	onStart,
	returnPath,
}: {
	/** Toast text when GitHub sign in fails without a message. */
	errorMessage: string;
	/** Page GitHub sends the user back to on failure ("/login" or "/signup"). */
	errorPage: string;
	online: boolean;
	/** Runs when the person presses it and the way to GitHub begins. */
	onStart?: () => void;
	/** Same origin path to land on after signing in. */
	returnPath: string;
}) {
	const [isPending, setIsPending] = useState(false);
	const isAttemptActive = useRef(false);

	// Back from GitHub can show this page as it was left, still connecting.
	usePageRestored(
		useCallback(() => {
			isAttemptActive.current = false;
			setIsPending(false);
		}, [])
	);

	const handleClick = async () => {
		if (isAttemptActive.current || !requireConnection()) {
			return;
		}
		isAttemptActive.current = true;
		onStart?.();
		let errorHandled = false;
		const showError = (message: string) => {
			if (errorHandled) {
				return;
			}
			errorHandled = true;
			isAttemptActive.current = false;
			setIsPending(false);
			toast.error(message);
		};
		setIsPending(true);
		try {
			await authClient.signIn.social(
				{
					callbackURL: `${window.location.origin}${returnPath}`,
					// On failure the page says why (auth-error-notice.tsx).
					errorCallbackURL: `${window.location.origin}${errorPage}?redirect=${encodeURIComponent(returnPath)}&${PROVIDER_PARAM}=github`,
					provider: "github",
				},
				{
					onError: (error) => {
						showError(authRequestError(error.error, errorMessage));
					},
				}
			);
		} catch {
			// It never got an answer, so the reason is the browser's own text.
			showError(connectionMessage(errorMessage));
		}
	};

	return (
		<Button
			className="w-full"
			data-testid="github-oauth-button"
			disabled={isPending || !online}
			onClick={handleClick}
			size="xl"
			type="button"
			variant="outline"
		>
			<GithubMark aria-hidden="true" className="size-5" />
			{isPending ? "Connecting to GitHub..." : "Continue with GitHub"}
		</Button>
	);
}
