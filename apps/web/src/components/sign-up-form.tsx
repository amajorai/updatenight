"use client";

import { SignUpFormView } from "@updatenight/ui/components/sign-up-form-view";
import { emailAuthCallbacks } from "@updatenight/ui/lib/email-auth-callbacks";
import { sonnerNotifier } from "@updatenight/ui/lib/sonner-notifier";
import { authPageHref, useAuthPage } from "@/src/hooks/use-auth-page";
import { useSignInProvider } from "@/src/hooks/use-sign-in-provider";
import { authClient } from "@/src/lib/auth-client";
import { authRequestError } from "@/src/lib/auth-errors";
import { purgeUserData } from "@/src/lib/offline/messages";
import { requireConnection } from "@/src/lib/offline/use-online";
import { ONBOARDING_PATH } from "@/src/lib/self-library";
import { noteSignUpStarted } from "@/src/lib/sign-up-events";
import { captchaFetchOptions } from "@/src/lib/turnstile";
import { AuthLink } from "./auth-dialog";
import { AuthErrorNotice } from "./auth-error-notice";
import { BarePageHeader } from "./bare-page-header";
import { GitHubSignInButton } from "./github-sign-in-button";
import { ConsentLine } from "./legal/consent-line";
import { ConnectionNotice } from "./offline/offline-indicator";
import { useTurnstile } from "./turnstile-widget";

/** Web signup form: shared view, Better Auth calls, offline guard, GitHub sign in. */
export default function SignUpForm() {
	const {
		inDialog,
		online,
		pending,
		redirect,
		returnPath: asked,
	} = useAuthPage();
	// A new account picks what it loves first, unless a page sent it here.
	const returnPath = redirect ? asked : ONBOARDING_PATH;
	// Shown only when the server registers GitHub, so it never ends in
	// "Provider not found".
	const github = useSignInProvider("github");
	// Cloudflare Turnstile; nothing in a build without a site key.
	const captcha = useTurnstile();

	return (
		<SignUpFormView
			alternative={
				github ? (
					<GitHubSignInButton
						errorMessage="Unable to continue with GitHub"
						errorPage="/signup"
						online={online}
						onStart={() => noteSignUpStarted("github")}
						returnPath={returnPath}
					/>
				) : undefined
			}
			captcha={captcha.widget}
			consent={<ConsentLine action="creating an account" />}
			header={
				<BarePageHeader
					subtitle="Post your progress. Meet the people who care."
					title="Create account"
				/>
			}
			notice={
				<>
					<AuthErrorNotice />
					<ConnectionNotice className="mb-3" what="Sign up" />
				</>
			}
			online={online}
			onStart={() => noteSignUpStarted("email")}
			onSubmit={(value) => {
				if (!requireConnection()) {
					return;
				}
				const blocked = captcha.blocker();
				if (blocked) {
					sonnerNotifier.error(blocked);
					return;
				}
				const callbacks = emailAuthCallbacks({
					// What was kept for offline use belongs to the visitor before.
					beforeRedirect: purgeUserData,
					describeError: (error) =>
						authRequestError(error, "Unable to sign up"),
					notify: sonnerNotifier,
					// From the dialog, Back after signing in does not reopen it.
					replace: inDialog,
					returnPath,
					successMessage:
						"Account created. Check your inbox to confirm your email.",
				});
				return authClient.signUp.email(value, {
					...captchaFetchOptions(captcha.token()),
					...callbacks,
					onError: (context) => {
						// A token works once: the next try needs a new check.
						captcha.reset();
						callbacks.onError(context);
					},
				});
			}}
			pending={pending}
			renderSwitchLink={(props) => (
				<AuthLink href={authPageHref("/login", redirect)} {...props} />
			)}
		/>
	);
}
