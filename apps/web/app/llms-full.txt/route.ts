import { buildLlmsFullTxt } from "@/src/lib/seo/llms";
import { loadLlmsSections } from "@/src/lib/seo/llms-data";
import { feedHeaders, feedOrUnavailable } from "@/src/lib/seo/xml";
import { SITE_URL } from "@/src/lib/site";

// Built per request, never at build time: a build without the API must not
// bake in an empty feed.
export const dynamic = "force-dynamic";

/** The newest published entries of each kind, for AI assistants. */
export function GET(): Promise<Response> {
	return feedOrUnavailable("/llms-full.txt", async () => {
		const sections = await loadLlmsSections();
		return new Response(buildLlmsFullTxt(SITE_URL, sections), {
			headers: feedHeaders("text/plain"),
		});
	});
}
