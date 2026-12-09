import "server-only";
import { redirect } from "next/navigation";
import { authReturnPath } from "@/src/lib/auth-return-path";
import { getServerSession } from "@/src/lib/auth-server";

type AuthPageSearchParams = Promise<{ redirect?: string | string[] }>;

/**
 * The login and signup pages only make sense signed out: a signed-in visitor
 * goes where a fresh sign-in would have sent them.
 */
export async function redirectIfSignedIn(
	searchParams: AuthPageSearchParams
): Promise<void> {
	const session = await getServerSession();
	if (session) {
		redirect(authReturnPath((await searchParams).redirect));
	}
}
