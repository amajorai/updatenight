import { type NextRequest, NextResponse } from "next/server";
import { WELCOME_COOKIE, WELCOME_MAX_AGE } from "@/src/lib/welcome";
import { closeWelcomeForAccount } from "@/src/lib/welcome-account";

/**
 * Remembers that the welcome banner of the home feed was closed. It takes no
 * input. It sets a cookie that hides the banner in this browser at once,
 * signed in or not. The page reads the cookie too (for a copy kept offline),
 * so it is not httpOnly. For a signed-in visitor it also tells the API, which
 * marks the account itself, so the banner stays closed on the other devices
 * of that account; the API takes the account from the session alone.
 */
export async function POST(request: NextRequest) {
	await closeWelcomeForAccount({
		cookie: request.headers.get("cookie"),
		origin: request.headers.get("origin"),
	});
	const response = new NextResponse(null, { status: 204 });
	response.cookies.set(WELCOME_COOKIE, "1", {
		maxAge: WELCOME_MAX_AGE,
		path: "/",
		sameSite: "lax",
		secure: process.env.NODE_ENV === "production",
	});
	return response;
}
