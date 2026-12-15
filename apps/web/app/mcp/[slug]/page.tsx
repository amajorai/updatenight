import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ItemReplies } from "@/src/components/community/thread/item-replies";
import { EntryDetailClient } from "@/src/components/entry-detail-client";
import { ENTRY_SHARE } from "@/src/components/entry-page/entry-header";
import { EntryPage } from "@/src/components/entry-page/entry-page";
import { JsonLd } from "@/src/components/json-ld";
import { EntryLinks } from "@/src/components/seo/entry-links";
import { ListingShareExtras } from "@/src/components/share/listing-share-extras";
import { PageShare } from "@/src/components/share/page-share";
import { fetchEntryDetail } from "@/src/lib/fetch-entry-detail";
import { catalogEntryJsonLd } from "@/src/lib/json-ld";
import { entryShareSubject } from "@/src/lib/share/subjects";
import { NOT_FOUND_METADATA } from "@/src/lib/site";

export async function generateMetadata({
	params,
}: {
	params: Promise<{ slug: string }>;
}): Promise<Metadata> {
	const { slug } = await params;
	const entry = await fetchEntryDetail("mcp", slug);
	if (!entry) {
		return NOT_FOUND_METADATA;
	}
	return {
		title: entry.name,
		description: entry.tagline,
		alternates: { canonical: `/mcp/${entry.slug}` },
		openGraph: {
			type: "website",
			url: `/mcp/${entry.slug}`,
			title: entry.name,
			description: entry.tagline,
			images: [
				{
					url: `/og/mcp/${entry.slug}`,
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
			images: [`/og/mcp/${entry.slug}`],
		},
	};
}

export default async function McpPage({
	params,
}: {
	params: Promise<{ slug: string }>;
}) {
	const { slug } = await params;
	const entry = await fetchEntryDetail("mcp", slug);

	if (!entry) {
		notFound();
	}

	return (
		<>
			<EntryDetailClient hideBack kind={entry.kind} slug={entry.slug} />
			<JsonLd data={catalogEntryJsonLd({ ...entry, kind: "mcp" })} />
			<EntryPage
				actions={[
					{
						id: "share",
						label: "Share",
						node: (
							<PageShare
								count={{ kind: "mcp", slug: entry.slug }}
								kind="mcp"
								learnEntryId={String(entry._id)}
								path={`/mcp/${entry.slug}`}
								studio={entryShareSubject("mcp", entry)}
								tagline={entry.tagline}
								title={entry.name}
								triggerClassName={ENTRY_SHARE}
							/>
						),
					},
				]}
				entry={entry}
				kind="mcp"
			>
				<Suspense fallback={null}>
					<EntryLinks entry={entry} kind="mcp" />
				</Suspense>
				<ItemReplies
					className="mt-14"
					id={String(entry._id)}
					itemType="entry"
					label={entry.name}
				/>
				<ListingShareExtras
					className="mt-10 border-border/60 border-t pt-6"
					kind="mcp"
					name={entry.name}
					slug={entry.slug}
					tagline={entry.tagline}
				/>
			</EntryPage>
		</>
	);
}
