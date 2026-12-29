import { viewPath } from "@/src/lib/view-path";
import { jsonOf, postForVisitor } from "@/src/lib/visitor-post";

/**
 * Counts one opened page: an entry, a community post or a news story. Tabs
 * from older releases keep calling this, so its address and its input stay
 * as they are.
 */
export async function POST(request: Request) {
	const path = viewPath(await jsonOf(request));
	if (!path) {
		return new Response(null, { status: 400 });
	}
	await postForVisitor(request.headers, path);
	return new Response(null, { status: 204 });
}
