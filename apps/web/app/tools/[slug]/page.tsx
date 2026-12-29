import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ItemReplies } from "@/src/components/community/thread/item-replies";
import { EntryDetailClient } from "@/src/components/entry-detail-client";
import {
	ENTRY_SAVE,
	ENTRY_SHARE,
} from "@/src/components/entry-page/entry-header";
import { EntryPage } from "@/src/components/entry-page/entry-page";
import { JsonLd } from "@/src/components/json-ld";
import { SavePopover } from "@/src/components/save-popover";
import { EntryLinks } from "@/src/components/seo/entry-links";
import { ListingShareExtras } from "@/src/components/share/listing-share-extras";
import { PageShare } from "@/src/components/share/page-share";
import { ToolDetailClient } from "@/src/components/tool-detail-client";
import { fetchEntryDetail } from "@/src/lib/fetch-entry-detail";
import { catalogEntryJsonLd } from "@/src/lib/json-ld";
import { serverSaveStatus } from "@/src/lib/save-status-server";
import { entryShareSubject } from "@/src/lib/share/subjects";
import { NOT_FOUND_METADATA } from "@/src/lib/site";

export async function generateMetadata({
	params,
}: {
	params: Promise<{ slug: string }>;
}): Promise<Metadata> {
	const { slug } = await params;
	const entry = await fetchEntryDetail("tool", slug);
	if (!entry) {
		return NOT_FOUND_METADATA;
	}
	return {
		title: entry.name,
		description: entry.tagline,
		alternates: { canonical: `/tools/${entry.slug}` },
		openGraph: {
			type: "website",
			url: `/tools/${entry.slug}`,
			title: entry.name,
			description: entry.tagline,
			images: [
				{
					url: `/og/tool/${entry.slug}`,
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
			images: [`/og/tool/${entry.slug}`],
		},
	};
}

export default async function ToolPage({
	params,
}: {
	params: Promise<{ slug: string }>;
}) {
	const { slug } = await params;
	const entry = await fetchEntryDetail("tool", slug);

	if (!entry) {
		notFound();
	}

	const status = await serverSaveStatus(entry._id);

	return (
		<>
			<EntryDetailClient hideBack kind={entry.kind} slug={entry.slug} />
			<JsonLd data={catalogEntryJsonLd({ ...entry, kind: "tool" })} />
			<EntryPage
				actions={[
					{
						id: "save",
						pin: true,
						node: (
							<SavePopover
								className={ENTRY_SAVE}
								entryId={entry._id}
								initialCollectionIds={status?.collectionIds}
								initialSaved={status?.saved}
								initialSaveId={status?.saveId}
								name={entry.name}
								size="md"
							/>
						),
					},
					{
						id: "request-update",
						label: "Request update",
						node: (
							<ToolDetailClient
								entryKind="tool"
								entryName={entry.name}
								entrySlug={entry.slug}
							/>
						),
					},
					{
						id: "share",
						label: "Share",
						node: (
							<PageShare
								count={{ kind: "tool", slug: entry.slug }}
								kind="tool"
								learnEntryId={String(entry._id)}
								path={`/tools/${entry.slug}`}
								studio={entryShareSubject("tool", entry)}
								tagline={entry.tagline}
								title={entry.name}
								triggerClassName={ENTRY_SHARE}
							/>
						),
					},
				]}
				entry={entry}
				kind="tool"
			>
				<Suspense fallback={null}>
					<EntryLinks entry={entry} kind="tool" />
				</Suspense>
				<ItemReplies
					className="mt-14"
					id={String(entry._id)}
					itemType="entry"
					label={entry.name}
				/>
				<ListingShareExtras
					className="mt-10 border-border/60 border-t pt-6"
					kind="tool"
					name={entry.name}
					slug={entry.slug}
					tagline={entry.tagline}
				/>
			</EntryPage>
		</>
	);
}
