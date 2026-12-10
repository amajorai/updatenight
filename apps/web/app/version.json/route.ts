import { BUILD_ID } from "@/src/lib/fresh/build-id";
import { NO_CACHE } from "@/src/lib/fresh/cache-control";

// The build that is deployed now. An open page compares it with its own
// (lib/build-watch.ts) and loads again, quietly, when a deploy has replaced
// it. Never kept by a cache, the service worker included (public/sw/routes.js).

export const dynamic = "force-dynamic";

export function GET(): Response {
	return Response.json(
		{ build: BUILD_ID },
		{ headers: { "Cache-Control": NO_CACHE } }
	);
}
