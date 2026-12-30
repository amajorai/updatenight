import { signOutWithAlerts } from "@/src/lib/alerts";
import { authClient } from "@/src/lib/auth-client";
import { purgeUserData } from "@/src/lib/offline/messages";

/**
 * Signs out and opens the sign-in page, which leads back to `returnPath`. The
 * first two-step method can only be added soon after a sign-in, and the
 * sign-in page sends a person who is signed in away. Somebody else may sign in
 * there, so this ends the alerts of this browser like every sign-out.
 */
export async function signInAgain(
	returnPath: string,
	signOut: () => Promise<{ error: unknown }> = () => authClient.signOut()
): Promise<void> {
	const signedOut = await signOutWithAlerts(
		async () => !(await signOut()).error
	);
	if (!signedOut) {
		throw new Error("You are still signed in. Try again in a moment.");
	}
	await purgeUserData();
	window.location.assign(`/login?redirect=${encodeURIComponent(returnPath)}`);
}
