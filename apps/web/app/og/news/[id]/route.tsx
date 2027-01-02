import { notFound } from "next/navigation";
import { isNotFoundError } from "@/src/lib/api-error";
import { publicFetch } from "@/src/lib/public-api";
import { ogLogoHosts } from "../../og-facts";
import { loadOgLogo } from "../../og-logo";
import { newsCardFields, type OgNewsStory } from "../../og-news";
import { renderOg } from "../../og-render";
import { OgNews } from "../../og-templates";

// Native takumi core can only run on the Node.js runtime.
export const runtime = "nodejs";
// A story's title and picture can be corrected, so its card is always drawn
// from what the API says now, never from a kept answer.
export const revalidate = 0;

const STORY_ID = /^[a-f\d]{24}$/i;

async function fetchStory(id: string): Promise<OgNewsStory | null> {
	if (!STORY_ID.test(id)) {
		return null;
	}
	try {
		return await publicFetch<OgNewsStory>(`/api/news/${id}`, { revalidate });
	} catch (error) {
		if (isNotFoundError(error)) {
			return null;
		}
		throw error;
	}
}

/**
 * The share card of a news story: its headline, category, outlet and date,
 * with its picture when that comes from our own image storage.
 */
export async function GET(
	_req: Request,
	{ params }: { params: Promise<{ id: string }> }
) {
	const { id } = await params;
	const story = await fetchStory(id);
	if (!story) {
		notFound();
	}
	const { imageUrl, ...fields } = newsCardFields(story);
	const image = await loadOgLogo(imageUrl, ogLogoHosts());
	return renderOg(<OgNews {...fields} image={image} seed={id} />);
}
