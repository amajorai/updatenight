import { isNewsletterPublic } from "@/src/lib/newsletter-public";
import { fetchLandingOverview } from "@/src/lib/seo/landings-data";
import { buildLlmsTxt } from "@/src/lib/seo/llms";
import { feedHeaders } from "@/src/lib/seo/xml";
import { SITE_URL } from "@/src/lib/site";

// Built on each request, because the newsletter switch is read on the running
// server. The one answer it needs is kept an hour, and so is the file itself
// (feedHeaders). Without that answer the file leaves the counts out.
export const dynamic = "force-dynamic";

/** A markdown map of the site for AI assistants (llmstxt.org). */
export async function GET(): Promise<Response> {
	const overview = await fetchLandingOverview();
	return new Response(
		buildLlmsTxt(SITE_URL, { newsletter: isNewsletterPublic(), overview }),
		{ headers: feedHeaders("text/plain") }
	);
}
