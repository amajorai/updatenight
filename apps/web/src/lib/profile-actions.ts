"use server";

import { accountProfileProblem } from "@/src/lib/account-profile";
import { serverFetch } from "@/src/lib/server-api";

/**
 * Saves the name and username of the account. The reason of a refusal comes
 * back as text: Next.js hides the message of an error an action throws.
 */
export async function updateProfileAction(data: {
	name: string;
	username?: string;
}): Promise<{ problem?: string }> {
	try {
		await serverFetch("/api/auth/update-user", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(data),
		});
		return {};
	} catch (error) {
		return { problem: accountProfileProblem(error) };
	}
}
