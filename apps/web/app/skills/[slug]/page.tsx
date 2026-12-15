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
			<EntryPage
				actions={[
					{
						id: "share",
						label: "Share",
						node: (
							<PageShare
								count={{ kind: "skill", slug: entry.slug }}
								kind="skill"
								learnEntryId={String(entry._id)}
								path={`/skills/${entry.slug}`}
								studio={entryShareSubject("skill", entry)}
								tagline={entry.tagline}
								title={entry.name}
								triggerClassName={ENTRY_SHARE}
							/>
						),
					},
				]}
				entry={entry}
				kind="skill"
			>
				<Suspense fallback={null}>
					<EntryLinks entry={entry} kind="skill" />
				</Suspense>
				<ItemReplies
					className="mt-14"
					id={String(entry._id)}
					itemType="entry"
					label={entry.name}
				/>
				<ListingShareExtras
					className="mt-10 border-border/60 border-t pt-6"
					kind="skill"
					name={entry.name}
					slug={entry.slug}
					tagline={entry.tagline}
				/>
			</EntryPage>
		</>
	);
}
