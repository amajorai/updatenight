import "server-only";
import { headers } from "next/headers";
import { cache } from "react";
import { serverFetch } from "./server-api";
import { hasSessionCookieIn } from "./session-cookie";

type Session = {
	user: {
		id: string;
		email: string;
		emailVerified?: boolean;
		name?: string;
		username?: string;
		image?: string | null;
		role?: string;
		// When this account closed the welcome banner of the home feed.
		welcomeClosedAt?: string | null;
	};
} | null;

/**
 * The session of the viewer, null when they are signed out. Read once per
 * request, however many layouts and pages ask.
 *
 * It throws when the check itself failed: taken for "signed out", a member
 * would be sent to sign in although their session is fine. The page then
 * shows its error screen with a retry. A browser without a session cookie is
 * signed out for sure, so visitors are never asked about. A page that anyone
 * may read takes getSessionIfKnown (./session-if-known.ts).
 */
export const getServerSession = cache(async (): Promise<Session> => {
	if (!hasSessionCookieIn((await headers()).get("cookie"))) {
		return null;
	}
	// Better Auth answers { session, user }, or null for a session that ended.
	const answer = await serverFetch<Session>("/api/auth/get-session");
	return answer?.user ? answer : null;
});
