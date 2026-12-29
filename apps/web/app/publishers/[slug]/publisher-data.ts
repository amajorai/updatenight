import type { DiscoveryEntry } from "@/src/components/discovery";
import { isNotFoundError } from "@/src/lib/api-error";
import { entryGithub, entryMaker, entryOwnLogo } from "@/src/lib/catalog-entry";
import { serverFetch } from "@/src/lib/server-api";

interface ApiEntry {
	_id: string;
	categories: string[];
	featured: boolean;
	kind: "tool" | "skill" | "mcp";
	name: string;
	ogImage?: string;
	pricing: string;
	screenshots?: string[];
	slug: string;
	sponsored: boolean;
	tagline: string;
}

interface ApiBrand {
	_id: string;
	description?: string;
	/** Its published entries. */
	entryCount: number;
	logo?: string;
	name: string;
	/** Published news stories from this publisher as an outlet. */
	newsCount?: number;
	orgId?: string;
	slug: string;
	verified: boolean;
	/** The domain the team proved, when the badge came from it. */
	verifiedDomain?: string;
	website?: string;
}

type Read = <T>(path: string) => Promise<T>;

/**
 * The entries of a publisher, null when they could not be read. They are one
 * part of the page, so a slow list does not take the rest of it down. A 404
 * is a missing publisher, which is for the caller.
 */
async function readEntries(
	slug: string,
	read: Read
): Promise<ApiEntry[] | null> {
	try {
		return await read<ApiEntry[]>(`/api/brands/${slug}/entries`);
	} catch (error) {
		if (isNotFoundError(error)) {
			throw error;
		}
		console.error("[publisher] entries not loaded", error);
		return null;
	}
}

/**
 * A publisher with its entries and counts; null when there is none. Only a
 * 404 is a missing publisher: when the publisher itself cannot be read, the
 * error reaches the error screen.
 */
export async function loadPublisher(slug: string, read: Read = serverFetch) {
	try {
		const [brand, found] = await Promise.all([
			read<ApiBrand>(`/api/brands/${slug}`),
			readEntries(slug, read),
		]);
		// With no entries to show, a list that failed is no loss.
		const entries = found ?? (brand.entryCount === 0 ? [] : null);

		// Every entry here is this publisher's, so its cards carry the publisher
		// as maker. A gallery card's logo tile shows the maker's logo, and an
		// entry without one would otherwise fall back to a letter.
		const maker = entryMaker({ brand });

		return {
			publisher: {
				_id: brand._id,
				name: brand.name,
				slug: brand.slug,
				logo: brand.logo,
				website: brand.website,
				description: brand.description,
				verified: brand.verified,
				verifiedDomain: brand.verifiedDomain,
				orgId: brand.orgId,
			},
			stories: brand.newsCount ?? 0,
			entryCount: entries ? entries.length : brand.entryCount,
			/** Null when the list could not be loaded. */
			entries:
				entries?.map(
					(e): DiscoveryEntry => ({
						_id: e._id,
						kind: e.kind,
						slug: e.slug,
						name: e.name,
						tagline: e.tagline,
						pricing: e.pricing as DiscoveryEntry["pricing"],
						categories: e.categories,
						ogImage: e.ogImage,
						logo: entryOwnLogo(e),
						github: entryGithub(e),
						sponsored: e.sponsored,
						featured: e.featured,
						brand: maker,
					})
				) ?? null,
		};
	} catch (error) {
		if (isNotFoundError(error)) {
			return null;
		}
		throw error;
	}
}
