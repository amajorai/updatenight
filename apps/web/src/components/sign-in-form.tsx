"use client";

import { SignInFormView } from "@updatenight/ui/components/sign-in-form-view";
import { emailAuthCallbacks } from "@updatenight/ui/lib/email-auth-callbacks";
import { sonnerNotifier } from "@updatenight/ui/lib/sonner-notifier";
import { useState } from "react";
import { authPageHref, useAuthPage } from "@/src/hooks/use-auth-page";
import { useSignInProvider } from "@/src/hooks/use-sign-in-provider";
import { authClient } from "@/src/lib/auth-client";
import { authRequestError } from "@/src/lib/auth-errors";
import { purgeUserData } from "@/src/lib/offline/messages";
import { requireConnection } from "@/src/lib/offline/use-online";
import { captchaFetchOptions } from "@/src/lib/turnstile";
import { AuthLink } from "./auth-dialog";
import { AuthErrorNotice } from "./auth-error-notice";
import { BarePageHeader } from "./bare-page-header";
import { GitHubSignInButton } from "./github-sign-in-button";
import { ConnectionNotice } from "./offline/offline-indicator";
import { useTurnstile } from "./turnstile-widget";
import { SignInSecondStep } from "./two-step/sign-in-second-step";

/** Web login form: shared view, Better Auth calls, offline guard, GitHub sign in. */
export default function SignInForm() {
	const { inDialog, online, pending, redirect, returnPath } = useAuthPage();
	// Shown only when the server registers GitHub, so it never ends in
	// "Provider not found".
	const github = useSignInProvider("github");
	// Cloudflare Turnstile; nothing in a build without a site key.
	const captcha = useTurnstile();
	// The password was right and the account has an authenticator app.
	const [secondStep, setSecondStep] = useState(false);
	const callbacks = emailAuthCallbacks({
		// What was kept for offline use belongs to the visitor before.
		beforeRedirect: purgeUserData,
		describeError: (error) => authRequestError(error, "Unable to sign in"),
		notify: sonnerNotifier,
		// From the dialog, Back after signing in does not reopen it.
		replace: inDialog,
		returnPath,
		successMessage: "Sign in successful",
	});

	if (secondStep) {
		return (
			<SignInSecondStep
				onRestart={() => setSecondStep(false)}
				onSignedIn={callbacks.onSuccess}
			/>
		);
	}

	return (
		<SignInFormView
			alternative={
				github ? (
					<GitHubSignInButton
						errorMessage="Unable to sign in with GitHub"
						errorPage="/login"
						online={online}
						returnPath={returnPath}
					/>
				) : undefined
			}
			captcha={captcha.widget}
			footnote={
				<AuthLink
					className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
					href={authPageHref("/forgot-password", redirect)}
				>
					Forgot password?
				</AuthLink>
			}
			header={
				<BarePageHeader
					subtitle="Discover what builders are shipping, and share your own."
					title="Welcome back"
				/>
			}
			notice={
				<>
					<AuthErrorNotice />
					<ConnectionNotice className="mb-3" what="Sign in" />
				</>
			}
			online={online}
			onSubmit={(value) => {
				if (!requireConnection()) {
					return;
				}
				const blocked = captcha.blocker();
				if (blocked) {
					sonnerNotifier.error(blocked);
					return;
				}
				return authClient.signIn.email(value, {
					...captchaFetchOptions(captcha.token()),
					...callbacks,
					onError: (context) => {
						// A token works once: the next try needs a new check.
						captcha.reset();
						callbacks.onError(context);
					},
					onSuccess: async ({ data }) => {
						if (data?.twoFactorRedirect) {
							setSecondStep(true);
							return;
						}
						await callbacks.onSuccess();
					},
				});
			}}
			pending={pending}
			renderSwitchLink={(props) => (
				<AuthLink href={authPageHref("/signup", redirect)} {...props} />
			)}
		/>
	);
}
