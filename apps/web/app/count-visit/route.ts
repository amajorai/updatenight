import { insightVisitOf } from "@/src/lib/insight-visit";
import { jsonOf, postForVisitor } from "@/src/lib/visitor-post";

/**
 * Counts one visit for the insights of a post's author or a profile's owner:
 * what kind of place it came from, or a click on the profile's website.
 */
export async function POST(request: Request) {
	const visit = insightVisitOf(await jsonOf(request));
	if (!visit) {
		return new Response(null, { status: 400 });
	}
	await postForVisitor(request.headers, "/api/account-insights/visit", visit);
	return new Response(null, { status: 204 });
}
