import type { DiscoveryEntry } from "@/src/components/discovery";
import { JsonLd } from "@/src/components/json-ld";
import { ListingError } from "@/src/components/listing-error";
import { ListShare } from "@/src/components/share/list-share";
import { publishersListJsonLd } from "@/src/lib/seo/page-lists";
import { publishersListMetadata } from "@/src/lib/seo/pages";
import { serverFetch } from "@/src/lib/server-api";
import { type PublisherKind, publisherKind } from "./publisher-kind-filter";
import { PublishersClient } from "./publishers-client";

export const generateMetadata = publishersListMetadata;

interface ApiBrand {
	_id: string;
	description?: string;
	logo?: string;
	name: string;
	/** Published stories; sent with `kind=outlets`. */
	newsCount?: number;
	slug: string;
	verified: boolean;
}

async function fetchPublishers(
	kind: PublisherKind
): Promise<ApiBrand[] | null> {
	try {
		return await serverFetch<ApiBrand[]>(`/api/brands?kind=${kind}`);
	} catch {
		// null, not [], so a failed call never looks like an empty list.
		return null;
	}
}

function toDiscoveryEntry(brand: ApiBrand): DiscoveryEntry {
	return {
		_id: brand._id,
		kind: "tool",
		variant: "publisher",
		href: `/publishers/${brand.slug}`,
		slug: brand.slug,
		name: brand.name,
		tagline: brand.description ?? "",
		ogImage: brand.logo,
		verified: brand.verified,
		newsCount: brand.newsCount,
		pricing: "free",
		categories: [],
		sponsored: false,
		featured: false,
	};
}

export default async function PublishersPage({
	searchParams,
}: {
	searchParams: Promise<{ kind?: string | string[] }>;
}) {
	const kind = publisherKind((await searchParams).kind);
	const publishers = await fetchPublishers(kind);
	if (!publishers) {
		return <ListingError title="Publishers" />;
	}

	// The plain list, which is the canonical one, names the tool makers.
	const listJsonLd =
		kind === "makers" ? publishersListJsonLd(publishers) : null;

	return (
		<>
			{listJsonLd && <JsonLd data={listJsonLd} />}
			<PublishersClient
				kind={kind}
				publishers={publishers.map(toDiscoveryEntry)}
			/>
			<ListShare path="/publishers" title="Publishers" />
		</>
	);
}
