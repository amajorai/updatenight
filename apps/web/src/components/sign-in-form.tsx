"use client";

import { SignInFormView } from "@updatenight/ui/components/sign-in-form-view";
import { emailAuthCallbacks } from "@updatenight/ui/lib/email-auth-callbacks";
import { sonnerNotifier } from "@updatenight/ui/lib/sonner-notifier";
import Link from "next/link";
import { authPageHref, useAuthPage } from "@/src/hooks/use-auth-page";
import { useSignInProvider } from "@/src/hooks/use-sign-in-provider";
import { authClient } from "@/src/lib/auth-client";
import { purgeUserData } from "@/src/lib/offline/messages";
import { requireConnection } from "@/src/lib/offline/use-online";
import { GitHubSignInButton } from "./github-sign-in-button";
import { ConnectionNotice } from "./offline/offline-indicator";
import { PageHeader } from "./page-header";
import { VerifyEmailNotice } from "./verify-email-notice";

/** Web login form: shared view, Better Auth calls, offline guard, GitHub sign in. */
export default function SignInForm() {
	const { online, pending, redirect, returnPath } = useAuthPage();
	// Shown only when the server registers GitHub, so it never ends in
	// "Provider not found".
	const github = useSignInProvider("github");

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
			header={
				<PageHeader subtitle="Sign in to your account" title="Welcome Back" />
			}
			notice={
				<>
					<VerifyEmailNotice returnPath={returnPath} />
					<ConnectionNotice className="mb-3" what="Sign in" />
				</>
			}
			online={online}
			onSubmit={(value) => {
				if (!requireConnection()) {
					return;
				}
				return authClient.signIn.email(
					value,
					emailAuthCallbacks({
						// What was kept for offline use belongs to the visitor before.
						beforeRedirect: purgeUserData,
						notify: sonnerNotifier,
						returnPath,
						successMessage: "Sign in successful",
					})
				);
			}}
			pending={pending}
			renderSwitchLink={(props) => (
				<Link href={authPageHref("/signup", redirect)} {...props} />
			)}
		/>
	);
}
