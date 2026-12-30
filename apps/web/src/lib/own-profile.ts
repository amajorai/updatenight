import "server-only";
import type { BuilderPortfolioResult } from "@updatenight/types";
import type { NextRequest } from "next/server";
import { getServerSession } from "./auth-server";
import { ownProfileTarget } from "./person-page";
import { serverFetch } from "./server-api";

/**
 * The viewer's own profile, null when they have none. A failed read throws:
 * taken for "none", it would offer the form for a first profile, which saves
 * over the real one.
 */
export async function getOwnProfile(): Promise<
	BuilderPortfolioResult["profile"]
> {
	const result = await serverFetch<BuilderPortfolioResult>(
		"/api/community/profile/self"
	);
	return result.profile;
}

/** The handle of the viewer's page, undefined when it could not be read. */
async function getOwnHandle(): Promise<string | null | undefined> {
	try {
		return (await getOwnProfile())?.handle ?? null;
	} catch {
		return;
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
	const location = ownProfileTarget({
		from,
		handle: session ? await getOwnHandle() : null,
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
