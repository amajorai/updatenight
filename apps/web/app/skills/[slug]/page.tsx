import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EntryDetailClient } from "@/src/components/entry-detail-client";
import { EntryPage } from "@/src/components/entry-page/entry-page";
import { JsonLd } from "@/src/components/json-ld";
import { fetchEntryDetail } from "@/src/lib/fetch-entry-detail";
import { catalogEntryJsonLd } from "@/src/lib/json-ld";
import { NOT_FOUND_METADATA } from "@/src/lib/site";

export async function generateMetadata({
	params,
}: {
	params: Promise<{ slug: string }>;
}): Promise<Metadata> {
	const { slug } = await params;
	const entry = await fetchEntryDetail("skill", slug);
	if (!entry) {
		return NOT_FOUND_METADATA;
	}
	return {
		title: entry.name,
		description: entry.tagline,
		alternates: { canonical: `/skills/${entry.slug}` },
		openGraph: {
			type: "website",
			url: `/skills/${entry.slug}`,
			title: entry.name,
			description: entry.tagline,
			images: [
				{
					url: `/og/skill/${entry.slug}`,
					width: 1200,
					height: 630,
					alt: entry.name,
				},
			],
		},
		twitter: {
			card: "summary_large_image",
			title: entry.name,
			description: entry.tagline,
			images: [`/og/skill/${entry.slug}`],
		},
	};
}

export default async function SkillPage({
	params,
}: {
	params: Promise<{ slug: string }>;
}) {
	const { slug } = await params;
	const entry = await fetchEntryDetail("skill", slug);

	if (!entry) {
		notFound();
	}

	return (
		<>
			<EntryDetailClient hideBack kind={entry.kind} slug={entry.slug} />
			<JsonLd data={catalogEntryJsonLd({ ...entry, kind: "skill" })} />
			<EntryPage entry={entry} kind="skill" />
		</>
	);
}
