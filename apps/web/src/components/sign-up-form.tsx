"use client";

import { SignUpFormView } from "@updatenight/ui/components/sign-up-form-view";
import { emailAuthCallbacks } from "@updatenight/ui/lib/email-auth-callbacks";
import { sonnerNotifier } from "@updatenight/ui/lib/sonner-notifier";
import Link from "next/link";
import { authPageHref, useAuthPage } from "@/src/hooks/use-auth-page";
import { useSignInProvider } from "@/src/hooks/use-sign-in-provider";
import { authClient } from "@/src/lib/auth-client";
import { authRequestError } from "@/src/lib/auth-errors";
import { purgeUserData } from "@/src/lib/offline/messages";
import { requireConnection } from "@/src/lib/offline/use-online";
import { ONBOARDING_PATH } from "@/src/lib/self-library";
import { AuthErrorNotice } from "./auth-error-notice";
import { GitHubSignInButton } from "./github-sign-in-button";
import { ConnectionNotice } from "./offline/offline-indicator";
import { PageHeader } from "./page-header";

/** Web signup form: shared view, Better Auth calls, offline guard, GitHub sign in. */
export default function SignUpForm() {
	const { online, pending, redirect, returnPath: asked } = useAuthPage();
	// A new account picks what it loves first, unless a page sent it here.
	const returnPath = redirect ? asked : ONBOARDING_PATH;
	// Shown only when the server registers GitHub, so it never ends in
	// "Provider not found".
	const github = useSignInProvider("github");

	return (
		<SignUpFormView
			alternative={
				github ? (
					<GitHubSignInButton
						errorMessage="Unable to continue with GitHub"
						errorPage="/signup"
						online={online}
						returnPath={returnPath}
					/>
				) : undefined
			}
			header={
				<PageHeader subtitle="Join Update Night" title="Create Account" />
			}
			notice={
				<>
					<AuthErrorNotice />
					<ConnectionNotice className="mb-3" what="Sign up" />
				</>
			}
			online={online}
			onSubmit={(value) => {
				if (!requireConnection()) {
					return;
				}
				return authClient.signUp.email(
					value,
					emailAuthCallbacks({
						// What was kept for offline use belongs to the visitor before.
						beforeRedirect: purgeUserData,
						describeError: (error) =>
							authRequestError(error, "Unable to sign up"),
						notify: sonnerNotifier,
						returnPath,
						successMessage: "Sign up successful",
					})
				);
			}}
			pending={pending}
			renderSwitchLink={(props) => (
				<Link href={authPageHref("/login", redirect)} {...props} />
			)}
		/>
	);
}
