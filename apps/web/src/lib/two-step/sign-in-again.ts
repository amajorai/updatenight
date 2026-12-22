import { authClient } from "@/src/lib/auth-client";
import { purgeUserData } from "@/src/lib/offline/messages";

/**
 * Signs out and opens the sign-in page, which leads back to `returnPath`. The
 * first two-step method can only be added soon after a sign-in, and the
 * sign-in page sends a person who is signed in away.
 */
export async function signInAgain(returnPath: string): Promise<void> {
	const { error } = await authClient.signOut();
	if (error) {
		throw new Error("You are still signed in. Try again in a moment.");
	}
	await purgeUserData();
	window.location.assign(`/login?redirect=${encodeURIComponent(returnPath)}`);
}
