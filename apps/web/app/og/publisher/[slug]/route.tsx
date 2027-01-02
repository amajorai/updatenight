import { notFound } from "next/navigation";
import { isNotFoundError } from "@/src/lib/api-error";
import { publicFetch } from "@/src/lib/public-api";
import { publisherCountLabels } from "@/src/lib/publisher-counts";
import { ogLogoHosts } from "../../og-facts";
import { loadOgLogo } from "../../og-logo";
import { renderOg } from "../../og-render";
import { OgProfile } from "../../og-templates-people";

// Native takumi core can only run on the Node.js runtime.
export const runtime = "nodejs";
// New stories and entries change the counts; the card is rebuilt every hour.
export const revalidate = 3600;

const SLUG = /^[\w.-]{1,120}$/;

interface OgPublisher {
	entryCount?: number;
	logo?: string;
	name: string;
	newsCount?: number;
}

interface OgPublisherEntry {
	name: string;
}

async function fetchPublisher(
	slug: string
): Promise<{ entries: OgPublisherEntry[]; publisher: OgPublisher } | null> {
	if (!SLUG.test(slug)) {
		return null;
	}
	try {
		const publisher = await publicFetch<OgPublisher>(`/api/brands/${slug}`, {
			revalidate,
		});
		const entries = publisher.entryCount
			? await publicFetch<OgPublisherEntry[]>(`/api/brands/${slug}/entries`, {
					revalidate,
				})
			: [];
		return { entries, publisher };
	} catch (error) {
		if (isNotFoundError(error)) {
			return null;
		}
		throw error;
	}
}

/**
 * The share card of a publisher, a tool maker or a news outlet: its name,
 * logo, what it has on Update Night ("46 stories", "3 entries · 12
 * stories") and the names of its first entries.
 */
export async function GET(
	_req: Request,
	{ params }: { params: Promise<{ slug: string }> }
) {
	const { slug } = await params;
	const data = await fetchPublisher(slug);
	if (!data) {
		notFound();
	}
	const { entries, publisher } = data;
	const logo = await loadOgLogo(publisher.logo, ogLogoHosts());
	return renderOg(
		// biome-ignore lint/a11y/useValidAriaRole: `role` is the label on the card, not an ARIA role
		<OgProfile
			avatar={logo}
			entries={entries.map((entry) => ({ name: entry.name }))}
			line={publisherCountLabels(
				publisher.entryCount ?? entries.length,
				publisher.newsCount ?? 0
			).join(" · ")}
			name={publisher.name}
			role="Publisher"
			seed={slug}
		/>
	);
}
