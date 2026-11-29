import { buildLlmsTxt } from "@/src/lib/seo/llms";
import { feedHeaders } from "@/src/lib/seo/xml";
import { SITE_URL } from "@/src/lib/site";

export const revalidate = 3600;

/** A markdown map of the site for AI assistants (llmstxt.org). */
export function GET(): Response {
	return new Response(buildLlmsTxt(SITE_URL), {
		headers: feedHeaders("text/plain"),
	});
}
