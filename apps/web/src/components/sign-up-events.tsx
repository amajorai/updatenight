"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { authClient } from "@/src/lib/auth-client";
import { countsSignUps, noteAccount } from "@/src/lib/sign-up-events";

/**
 * Tells the analytics that a sign-up was finished, whichever way it was done:
 * the page after it is the first with a session of a new account. Renders
 * nothing.
 */
export function SignUpEvents() {
	const pathname = usePathname();
	const { data } = authClient.useSession();
	const made = data ? new Date(data.user.createdAt).getTime() : null;

	useEffect(() => {
		if (made !== null && countsSignUps(pathname)) {
			noteAccount(made);
		}
	}, [made, pathname]);

	return null;
}
