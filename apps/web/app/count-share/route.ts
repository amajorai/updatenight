import { isShareEvent } from "@/src/lib/share/events";
import { jsonOf, postForVisitor } from "@/src/lib/visitor-post";

/**
 * Counts one share. Only the kind, the slug and the network go out; the
 * visitor's address is forwarded for the rate limit alone, and the API keeps
 * it only as a short lived hash. Tabs from older releases keep calling this,
 * so its address and its input stay as they are.
 */
export async function POST(request: Request) {
	const event = await jsonOf(request);
	if (!isShareEvent(event)) {
		return new Response(null, { status: 400 });
	}
	const { kind, network, slug } = event;
	await postForVisitor(request.headers, "/api/share-events", {
		kind,
		slug,
		network,
	});
	return new Response(null, { status: 204 });
}
