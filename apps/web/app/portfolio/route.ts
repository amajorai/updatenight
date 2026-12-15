import type { NextRequest } from "next/server";
import { ownProfileRedirect } from "@/src/lib/own-profile";

/** The portfolio is part of your own page now, at `/people/<handle>`. */
export function GET(request: NextRequest) {
	return ownProfileRedirect(request, "/portfolio");
}
