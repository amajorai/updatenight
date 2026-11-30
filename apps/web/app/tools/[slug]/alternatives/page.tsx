import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AlternativesView } from "@/src/components/seo/landing-pages";
import { alternativesMetadata } from "@/src/lib/seo/landings";
import { fetchAlternatives } from "@/src/lib/seo/landings-data";
import { NOT_FOUND_METADATA } from "@/src/lib/site";

interface Props {
	params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
	const data = await fetchAlternatives("tool", (await params).slug);
	return data ? alternativesMetadata(data) : NOT_FOUND_METADATA;
}

export default async function ToolAlternativesPage({ params }: Props) {
	const data = await fetchAlternatives("tool", (await params).slug);
	if (!data) {
		notFound();
	}
	return <AlternativesView data={data} />;
}
