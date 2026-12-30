import "server-only";
import { getServerSession } from "./auth-server";

/**
 * The session for a page that anyone may read, where it only adds to what is
 * there: null for a visitor and also when the check failed, so the page stays
 * open. Never take it where null means "sign in first".
 */
export async function getSessionIfKnown(): ReturnType<typeof getServerSession> {
	try {
		return await getServerSession();
	} catch {
		return null;
	}
}
