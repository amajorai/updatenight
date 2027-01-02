"use client";

import { GithubMark } from "@updatenight/icons/github";
import {
	type SocialSignInProps,
	useSocialSignIn,
} from "@/src/hooks/use-social-sign-in";
import { authClient } from "@/src/lib/auth-client";
import { SocialButton } from "./social-button";

/** "Continue with GitHub" on the login and signup pages. */
export function GitHubSignInButton({
	online,
	short,
	...addresses
}: SocialSignInProps) {
	const { isPending, start } = useSocialSignIn(
		"github",
		addresses,
		(urls, handlers) =>
			authClient.signIn.social({ ...urls, provider: "github" }, handlers)
	);
	return (
		<SocialButton
			disabled={!online}
			icon={<GithubMark aria-hidden="true" className="size-5" />}
			isPending={isPending}
			name="GitHub"
			onPress={start}
			short={short}
			testId="github-oauth-button"
		/>
	);
}
