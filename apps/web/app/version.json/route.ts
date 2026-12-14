import { BUILD_ID } from "@/src/lib/fresh/build-id";
import { NO_CACHE } from "@/src/lib/fresh/cache-control";
import { GIT_SHA } from "@/src/lib/trace/build-info";

// The build that is deployed now. An open page compares it with its own
// (lib/build-watch.ts) and loads again, quietly, when a deploy has replaced
// it. Never kept by a cache, the service worker included (public/sw/routes.js).
// `commit` is the git commit it was built from, when the build knew it, so a
// bug report can name the exact code that was live.

export const dynamic = "force-dynamic";

export function GET(): Response {
	return Response.json(
		{ build: BUILD_ID, commit: GIT_SHA },
		{ headers: { "Cache-Control": NO_CACHE } }
	);
}
