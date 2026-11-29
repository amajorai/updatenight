import type { Metadata } from "next";
import type { DiscoveryEntry } from "@/src/components/discovery";
import { ListingError } from "@/src/components/listing-error";
import { ListShare } from "@/src/components/share/list-share";
import { serverFetch } from "@/src/lib/server-api";
import { PublishersClient } from "./publishers-client";

export const metadata: Metadata = {
	title: "Publishers",
	description: "Companies and organizations behind the tools in our catalog.",
};

interface ApiBrand {
	_id: string;
	description?: string;
	logo?: string;
	name: string;
	slug: string;
	verified: boolean;
}

async function fetchPublishers(): Promise<ApiBrand[] | null> {
	try {
		return await serverFetch<ApiBrand[]>("/api/brands");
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
		pricing: "free",
		categories: [],
		sponsored: false,
		featured: false,
	};
}

export default async function PublishersPage() {
	const publishers = await fetchPublishers();
	if (!publishers) {
		return (
			<ListingError
				subtitle="Companies and organizations behind the tools in our catalog."
				title="Publishers"
			/>
		);
	}

	return (
		<>
			<PublishersClient publishers={publishers.map(toDiscoveryEntry)} />
			<ListShare path="/publishers" title="Publishers" />
		</>
	);
}
