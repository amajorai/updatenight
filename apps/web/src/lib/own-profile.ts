import "server-only";
import type { BuilderPortfolioResult } from "@updatenight/types";
import type { NextRequest } from "next/server";
import { getServerSession } from "./auth-server";
import { ownProfileTarget } from "./person-page";
import { serverFetch } from "./server-api";

/** The viewer's own profile, null when they have none or it could not load. */
export async function getOwnProfile(): Promise<
	BuilderPortfolioResult["profile"]
> {
	try {
		const result = await serverFetch<BuilderPortfolioResult>(
			"/api/community/profile/self"
		);
		return result.profile;
	} catch {
		return null;
	}
}

/**
 * The redirect of `/profile` and `/portfolio` to your own page. A real 307,
 * never kept by a cache, since where it goes depends on who asks.
 */
export async function ownProfileRedirect(
	request: NextRequest,
	from: string
): Promise<Response> {
	const session = await getServerSession();
	const profile = session ? await getOwnProfile() : null;
	const location = ownProfileTarget({
		from,
		handle: profile?.handle ?? null,
		search: request.nextUrl.searchParams,
		signedIn: Boolean(session),
	});
	return new Response(null, {
		status: 307,
		headers: {
			"Cache-Control": "private, no-store",
			Location: location,
			"X-Robots-Tag": "noindex, nofollow",
		},
	});
}
