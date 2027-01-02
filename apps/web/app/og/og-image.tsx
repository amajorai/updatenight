import { isNotFoundError } from "@/src/lib/api-error";
import { publicFetch } from "@/src/lib/public-api";
import { entryFacts, ogLogoHosts } from "./og-facts";
import { loadOgLogo } from "./og-logo";
import { renderOg } from "./og-render";
import { OgEntry, OgSite } from "./og-templates";

export { OG_SIZE } from "@updatenight/carousel/night/theme";

/** How long a rendered entry card may be served before it is rebuilt. */
export const OG_REVALIDATE_SECONDS = 86_400;

/** The public fields of one entry that a share image uses. */
export interface OgEntryData {
	brand?: { logo?: string; name: string } | null;
	kind: string;
	name: string;
	pricing?: string;
	tagline?: string;
}

/** The site card (home and pages without a card of their own), as JPEG. */
export function renderSiteImage(props: {
	seed?: string;
	subtitle?: string;
	title?: string;
}) {
	return renderOg(<OgSite {...props} />);
}

/**
 * The card of a tool, skill, MCP server, library or component, as JPEG. The
 * logo is the publisher's, fetched from an allowed host with a short timeout;
 * without it the card shows the monogram. `maker` overrides the publisher
 * name (a component shows its library). `seed` is the address of the entry,
 * which picks its sky.
 */
export async function renderEntryImage(
	entry: OgEntryData,
	{ kind, maker, seed }: { kind: string; maker?: string; seed: string }
) {
	const logo = await loadOgLogo(entry.brand?.logo, ogLogoHosts());
	return renderOg(
		<OgEntry
			facts={entryFacts(entry)}
			kind={kind}
			logo={logo}
			maker={maker ?? entry.brand?.name}
			name={entry.name}
			seed={seed}
			tagline={entry.tagline}
		/>
	);
}

/**
 * Load the public fields of one entry without the visitor's cookies, so the
 * image is the same for everyone and can be cached. Null when the entry does
 * not exist.
 */
export async function fetchOgEntry(
	apiPath: string
): Promise<OgEntryData | null> {
	try {
		return await publicFetch(apiPath, { revalidate: OG_REVALIDATE_SECONDS });
	} catch (error) {
		if (isNotFoundError(error)) {
			return null;
		}
		throw error;
	}
}
