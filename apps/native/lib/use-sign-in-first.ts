import { type Href, router } from "expo-router";

import { authClient } from "@/lib/auth-client";

/** Answers whether the person is signed in; when not, it opens sign in. */
export function useSignInFirst(): () => boolean {
	const { data: session } = authClient.useSession();
	return () => {
		if (session?.user) {
			return true;
		}
		router.push("/sign-in" as Href);
		return false;
	};
}
