import { isNewsletterPublic } from "@/src/lib/newsletter-public";
import { buildLlmsTxt } from "@/src/lib/seo/llms";
import { feedHeaders } from "@/src/lib/seo/xml";
import { SITE_URL } from "@/src/lib/site";

// Built on each request: it costs no fetch, and the newsletter switch is
// read on the running server. Caches keep it an hour (feedHeaders).
export const dynamic = "force-dynamic";

/** A markdown map of the site for AI assistants (llmstxt.org). */
export function GET(): Response {
	return new Response(
		buildLlmsTxt(SITE_URL, { newsletter: isNewsletterPublic() }),
		{
			headers: feedHeaders("text/plain"),
		}
	);
}
