import type { Metadata } from "next";
import type { DiscoveryEntry } from "@/src/components/discovery";
import { serverFetch } from "@/src/lib/server-api";
import { PublishersClient } from "./publishers-client";

export const metadata: Metadata = {
	title: "Publishers — Update Night",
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

async function fetchPublishers(): Promise<ApiBrand[]> {
	try {
		return await serverFetch<ApiBrand[]>("/api/brands");
	} catch {
		return [];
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

	return <PublishersClient publishers={publishers.map(toDiscoveryEntry)} />;
}
