import type { NextRequest } from "next/server";
import { ownProfileRedirect } from "@/src/lib/own-profile";

/** `/profile` is your own page at `/people/<handle>`. */
export function GET(request: NextRequest) {
	return ownProfileRedirect(request, "/profile");
}
