import { GithubMark } from "@updatenight/icons/github";
import { buttonVariants } from "@updatenight/ui/components/button";
import { cn } from "@updatenight/ui/lib/utils";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { fetchSaveStatus } from "@/src/actions/save-actions";
import { EntryDetailClient } from "@/src/components/entry-detail-client";
import { EntryMeta } from "@/src/components/entry-meta";
import { ImageCarousel } from "@/src/components/image-carousel";
import { JsonLd } from "@/src/components/json-ld";
import { SavePopover } from "@/src/components/save-popover";
import { EntryLinks } from "@/src/components/seo/entry-links";
import { ListingShareExtras } from "@/src/components/share/listing-share-extras";
import { PageShare } from "@/src/components/share/page-share";
import { ToolDetailClient } from "@/src/components/tool-detail-client";
import { fetchEntryDetail } from "@/src/lib/fetch-entry-detail";
import { catalogEntryJsonLd } from "@/src/lib/json-ld";
import { categoryChipHref } from "@/src/lib/seo/landings";
import { outboundRel } from "@/src/lib/seo/links";
import { NOT_FOUND_METADATA } from "@/src/lib/site";

interface EntryBody {
	gettingStarted?: string;
	keyFeatures?: string[];
	limitations?: string;
	overview?: string;
	useCases?: string;
}

function appendRef(url: string): string {
	try {
		const u = new URL(url);
		u.searchParams.set("ref", "updatenight");
		return u.toString();
	} catch {
		return url;
	}
}

function EntryBody({ body }: { body: EntryBody }) {
	return (
		<div className="mb-6 space-y-5">
			{body.overview && (
				<div>
					<h2 className="mb-2 font-medium text-base text-foreground">
						Overview
					</h2>
					<p className="text-base text-foreground/70 leading-relaxed">
						{body.overview}
					</p>
				</div>
			)}
			{body.useCases && (
				<div>
					<h2 className="mb-2 font-medium text-base text-foreground">
						Use Cases
					</h2>
					<p className="text-base text-foreground/70 leading-relaxed">
						{body.useCases}
					</p>
				</div>
			)}
			{body.keyFeatures && body.keyFeatures.length > 0 && (
				<div>
					<h2 className="mb-2 font-medium text-base text-foreground">
						Key Features
					</h2>
					<ul className="space-y-1">
						{body.keyFeatures.map((f) => (
							<li className="flex gap-2 text-base text-foreground/70" key={f}>
								<span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-muted-foreground/50" />
								{f}
							</li>
						))}
					</ul>
				</div>
			)}
			{body.limitations && (
				<div>
					<h2 className="mb-2 font-medium text-base text-foreground">
						Limitations
					</h2>
					<p className="text-base text-foreground/70 leading-relaxed">
						{body.limitations}
					</p>
				</div>
			)}
			{body.gettingStarted && (
				<div>
					<h2 className="mb-2 font-medium text-base text-foreground">
						Getting Started
					</h2>
					<p className="text-base text-foreground/70 leading-relaxed">
						{body.gettingStarted}
					</p>
				</div>
			)}
		</div>
	);
}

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

	const { saved, saveId, collectionIds } = await fetchSaveStatus(entry._id);

	const images = [
		...(entry.ogImage ? [entry.ogImage] : []),
		...(entry.screenshots ?? []),
	];

	return (
		<div className="container mx-auto max-w-4xl px-4 py-8">
			<EntryDetailClient kind={entry.kind} slug={entry.slug} />
			<JsonLd data={catalogEntryJsonLd({ ...entry, kind: "tool" })} />

			<div className="mb-8">
				<div className="mb-3">
					<h1 className="font-medium text-foreground text-lg tracking-tight">
						{entry.name}
					</h1>
					<p className="font-medium text-foreground/40 text-lg tracking-tight">
						{entry.tagline}
					</p>
				</div>

				<div className="mt-4 flex flex-wrap items-center gap-3">
					<a
						className={cn(buttonVariants({ variant: "default", size: "sm" }))}
						href={appendRef(entry.homepageUrl)}
						rel={outboundRel(entry)}
						target="_blank"
					>
						Visit site
					</a>
					{entry.repoUrl && (
						<a
							className={cn(
								buttonVariants({ variant: "secondary", size: "sm" })
							)}
							href={appendRef(entry.repoUrl)}
							rel={outboundRel(entry)}
							target="_blank"
						>
							<GithubMark className="size-4" />
							GitHub
						</a>
					)}
					{entry.docsUrl && (
						<a
							className={cn(
								buttonVariants({ variant: "secondary", size: "sm" })
							)}
							href={appendRef(entry.docsUrl)}
							rel={outboundRel(entry)}
							target="_blank"
						>
							Docs
						</a>
					)}
					<SavePopover
						entryId={entry._id}
						initialCollectionIds={collectionIds}
						initialSaved={saved}
						initialSaveId={saveId}
						size="md"
					/>
					<ToolDetailClient
						entryKind="tool"
						entryName={entry.name}
						entrySlug={entry.slug}
					/>
					<PageShare
						count={{ kind: "tool", slug: entry.slug }}
						kind="tool"
						path={`/tools/${entry.slug}`}
						tagline={entry.tagline}
						title={entry.name}
					/>
				</div>

				{entry.categories.length > 0 && (
					<div className="mt-3 flex flex-wrap gap-1.5">
						{entry.categories.map((cat) => (
							<Link
								className="inline-flex items-center rounded-full bg-foreground/10 px-2.5 py-0.5 text-foreground/70 text-xs transition-colors hover:bg-foreground/20 hover:text-foreground"
								href={categoryChipHref("tool", cat)}
								key={cat}
							>
								{cat}
							</Link>
						))}
					</div>
				)}

				<EntryMeta entry={entry} />
			</div>

			{images.length > 0 && (
				<div className="mb-8 px-6">
					<ImageCarousel images={images} name={entry.name} />
				</div>
			)}

			{entry.installSnippet && (
				<div className="mb-6">
					<h2 className="mb-2 font-medium text-base text-foreground">
						Install
					</h2>
					<pre className="overflow-x-auto rounded-md bg-foreground/5 px-4 py-3 font-mono text-foreground/80 text-sm">
						<code>{entry.installSnippet}</code>
					</pre>
				</div>
			)}

			{entry.description && (
				<div className="mb-6">
					<h2 className="mb-2 font-medium text-base text-foreground">About</h2>
					<p className="whitespace-pre-wrap text-base text-foreground/70 leading-relaxed">
						{entry.description}
					</p>
				</div>
			)}

			{entry.body && <EntryBody body={entry.body} />}

			{(entry.discountCode || entry.pricingNotes) && (
				<div className="mt-6 rounded-md bg-muted p-4">
					{entry.pricingNotes && (
						<p className="mb-2 text-base text-foreground/70">
							{entry.pricingNotes}
						</p>
					)}
					{entry.discountCode && (
						<p className="font-mono text-foreground text-sm">
							Code: <strong>{entry.discountCode}</strong>
							{entry.discountValue && (
								<span className="ml-2 text-foreground/50">
									({entry.discountValue})
								</span>
							)}
						</p>
					)}
				</div>
			)}

			<Suspense fallback={null}>
				<EntryLinks entry={entry} kind="tool" />
			</Suspense>
			<ListingShareExtras
				className="mt-10 border-border/60 border-t pt-6"
				kind="tool"
				name={entry.name}
				slug={entry.slug}
				tagline={entry.tagline}
			/>
		</div>
	);
}
