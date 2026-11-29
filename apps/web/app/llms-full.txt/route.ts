import { buildLlmsFullTxt } from "@/src/lib/seo/llms";
import { loadLlmsSections } from "@/src/lib/seo/llms-data";
import { feedHeaders } from "@/src/lib/seo/xml";
import { SITE_URL } from "@/src/lib/site";

export const revalidate = 3600;

/** The newest published entries of each kind, for AI assistants. */
export async function GET(): Promise<Response> {
	const sections = await loadLlmsSections();
	return new Response(buildLlmsFullTxt(SITE_URL, sections), {
		headers: feedHeaders("text/plain"),
	});
}
