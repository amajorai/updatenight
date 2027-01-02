"use client";

import type { SocialProviderId } from "@updatenight/auth/social-providers";
import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";
import { usePageRestored } from "@/src/hooks/use-page-restored";
import {
	authRequestError,
	PROVIDER_NAMES,
	PROVIDER_PARAM,
} from "@/src/lib/auth-errors";
import { connectionMessage } from "@/src/lib/offline/online";
import { requireConnection } from "@/src/lib/offline/use-online";

/** What each social sign-in button gets from its form. */
export interface SocialSignInProps {
	/** Page the service sends the person back to on failure. */
	errorPage: "/login" | "/signup";
	/** Where a new account goes, when that is not `returnPath`. */
	newAccountPath?: string;
	online: boolean;
	/** Called once when a press starts a sign-in, before anything is sent. */
	onStart?: (provider: SocialProviderId) => void;
	/** Same origin path to land on after signing in. */
	returnPath: string;
	/** Two buttons share the row, so each only says its name. */
	short: boolean;
}

interface SocialSignInUrls {
	callbackURL: string;
	errorCallbackURL: string;
	newUserCallbackURL?: string;
}

/** The addresses of one sign-in, all on this site. */
export function socialSignInUrls(
	origin: string,
	provider: SocialProviderId,
	{
		errorPage,
		newAccountPath,
		returnPath,
	}: Pick<SocialSignInProps, "errorPage" | "newAccountPath" | "returnPath">
): SocialSignInUrls {
	return {
		callbackURL: `${origin}${returnPath}`,
		// On failure the page says why (auth-error-notice.tsx).
		errorCallbackURL: `${origin}${errorPage}?redirect=${encodeURIComponent(returnPath)}&${PROVIDER_PARAM}=${provider}`,
		...(newAccountPath && { newUserCallbackURL: `${origin}${newAccountPath}` }),
	};
}

/**
 * One press of a "Continue with" button: once at a time, only with a
 * connection, and with one message when it fails. `send` makes the request,
 * with its provider written out, so a test can read which ones are used.
 */
export function useSocialSignIn(
	provider: SocialProviderId,
	props: Pick<
		SocialSignInProps,
		"errorPage" | "newAccountPath" | "onStart" | "returnPath"
	>,
	send: (
		urls: SocialSignInUrls,
		handlers: {
			onError: (context: {
				error: Parameters<typeof authRequestError>[0];
			}) => void;
		}
	) => Promise<unknown>
) {
	const [isPending, setIsPending] = useState(false);
	const isAttemptActive = useRef(false);

	// Back from the service can show this page as it was left, still connecting.
	usePageRestored(
		useCallback(() => {
			isAttemptActive.current = false;
			setIsPending(false);
		}, [])
	);

	const start = async () => {
		if (isAttemptActive.current || !requireConnection()) {
			return;
		}
		isAttemptActive.current = true;
		const failed = `Unable to continue with ${PROVIDER_NAMES[provider]}`;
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
		props.onStart?.(provider);
		try {
			await send(socialSignInUrls(window.location.origin, provider, props), {
				onError: ({ error }) => showError(authRequestError(error, failed)),
			});
		} catch {
			// It never got an answer, so the reason is the browser's own text.
			showError(connectionMessage(failed));
		}
	};

	return { isPending, start };
}
