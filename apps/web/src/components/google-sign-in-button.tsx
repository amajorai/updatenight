"use client";

import { GoogleMark } from "@updatenight/icons/google";
import {
	type SocialSignInProps,
	useSocialSignIn,
} from "@/src/hooks/use-social-sign-in";
import { authClient } from "@/src/lib/auth-client";
import { SocialButton } from "./social-button";

/** "Continue with Google" on the login and signup pages. */
export function GoogleSignInButton({
	online,
	short,
	...addresses
}: SocialSignInProps) {
	const { isPending, start } = useSocialSignIn(
		"google",
		addresses,
		(urls, handlers) =>
			authClient.signIn.social({ ...urls, provider: "google" }, handlers)
	);
	return (
		<SocialButton
			disabled={!online}
			icon={<GoogleMark aria-hidden="true" className="size-5" />}
			isPending={isPending}
			name="Google"
			onPress={start}
			short={short}
			testId="google-oauth-button"
		/>
	);
}
