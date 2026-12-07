import { NextResponse } from "next/server";
import { WELCOME_COOKIE, WELCOME_MAX_AGE } from "@/src/lib/welcome";

/**
 * Remembers in this browser that the welcome banner of the home feed was
 * closed. It takes no input and only sets a cookie that hides the banner,
 * so it needs no session. The page reads the cookie too (for a copy kept
 * offline), so it is not httpOnly.
 */
export function POST() {
	const response = new NextResponse(null, { status: 204 });
	response.cookies.set(WELCOME_COOKIE, "1", {
		maxAge: WELCOME_MAX_AGE,
		path: "/",
		sameSite: "lax",
		secure: process.env.NODE_ENV === "production",
	});
	return response;
}
