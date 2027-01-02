import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ItemReplies } from "@/src/components/community/thread/item-replies";
import { EntryDetailClient } from "@/src/components/entry-detail-client";
import { ENTRY_SHARE } from "@/src/components/entry-page/entry-header";
import { EntryPage } from "@/src/components/entry-page/entry-page";
import { JsonLd } from "@/src/components/json-ld";
import { DigestBlock } from "@/src/components/newsletter/digest-block";
import { EntryLinks } from "@/src/components/seo/entry-links";
import { ListingShareExtras } from "@/src/components/share/listing-share-extras";
import { PageShare } from "@/src/components/share/page-share";
import { fetchEntryDetail } from "@/src/lib/fetch-entry-detail";
import { catalogEntryJsonLd } from "@/src/lib/json-ld";
import { isNewsletterPublic } from "@/src/lib/newsletter-public";
import { entryMetadata } from "@/src/lib/seo/entry-metadata";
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
	return entryMetadata("mcp", entry);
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
				{isNewsletterPublic() && (
					<DigestBlock
						className="mt-14"
						source="entry-page"
						title="Get the best new tools by email"
					/>
				)}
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
