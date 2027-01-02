"use client";

import { SignUpFormView } from "@updatenight/ui/components/sign-up-form-view";
import { emailAuthCallbacks } from "@updatenight/ui/lib/email-auth-callbacks";
import { sonnerNotifier } from "@updatenight/ui/lib/sonner-notifier";
import { authPageHref, useAuthPage } from "@/src/hooks/use-auth-page";
import { authClient } from "@/src/lib/auth-client";
import { authRequestError } from "@/src/lib/auth-errors";
import { purgeUserData } from "@/src/lib/offline/messages";
import { requireConnection } from "@/src/lib/offline/use-online";
import { pendingActionCopy } from "@/src/lib/pending-action-copy";
import { ONBOARDING_PATH } from "@/src/lib/self-library";
import { noteSignUpStarted } from "@/src/lib/sign-up-events";
import { captchaFetchOptions } from "@/src/lib/turnstile";
import { AuthLink } from "./auth-dialog";
import { AuthErrorNotice } from "./auth-error-notice";
import { BarePageHeader } from "./bare-page-header";
import { ConsentLine } from "./legal/consent-line";
import { ConnectionNotice } from "./offline/offline-indicator";
import { SocialSignIn } from "./social-sign-in";
import { useTurnstile } from "./turnstile-widget";

/**
 * Web signup form: shared view, Better Auth calls, offline guard, social sign
 * in. After a press that needs an account it says what the account gives for
 * that.
 */
export default function SignUpForm() {
	const {
		action,
		inDialog,
		online,
		pending,
		providers,
		redirect,
		returnPath: asked,
	} = useAuthPage();
	// A new account picks what it loves first, unless a page sent it here. What
	// was pressed on that page waits until the picking is done.
	const returnPath = redirect && !action ? asked : ONBOARDING_PATH;
	// Cloudflare Turnstile; nothing in a build without a site key.
	const captcha = useTurnstile();

	return (
		<SignUpFormView
			alternative={
				providers.length > 0 && (
					<SocialSignIn
						errorPage="/signup"
						newAccountPath={action ? ONBOARDING_PATH : undefined}
						online={online}
						onStart={noteSignUpStarted}
						providers={providers}
						// Somebody who has an account goes straight back.
						returnPath={action ? asked : returnPath}
					/>
				)
			}
			captcha={captcha.widget}
			consent={<ConsentLine action="creating an account" />}
			header={
				<BarePageHeader
					subtitle={
						action
							? pendingActionCopy(action).offer
							: "Post your progress. Meet the people who care."
					}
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
