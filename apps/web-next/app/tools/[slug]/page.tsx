import { IconBrandGithub } from "@tabler/icons-react";
import { Brand, connectMongo, Entry } from "@updatenight/db";
import { buttonVariants } from "@updatenight/ui/components/button";
import { cn } from "@updatenight/ui/lib/utils";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { fetchSaveStatus } from "@/src/actions/save-actions";
import { EntryDetailClient } from "@/src/components/entry-detail-client";
import { EntryMeta } from "@/src/components/entry-meta";
import { ImageCarousel } from "@/src/components/image-carousel";
import { SavePopover } from "@/src/components/save-popover";
import { ToolDetailClient } from "@/src/components/tool-detail-client";

// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
type MongoLean = any;

interface EntryBody {
	gettingStarted?: string;
	keyFeatures?: string[];
	limitations?: string;
	overview?: string;
	useCases?: string;
}

interface EntryData {
	_id: string;
	body?: EntryBody | null;
	brand?: { _id: string; name: string; slug: string; logo?: string } | null;
	categories: string[];
	description?: string;
	discountCode?: string;
	discountValue?: string;
	docsUrl?: string;
	featured: boolean;
	homepageUrl: string;
	installSnippet?: string;
	kind: string;
	name: string;
	ogImage?: string;
	priceEstimate?: string;
	pricing: string;
	pricingNotes?: string;
	publishedAt?: string;
	repoUrl?: string;
	screenshots?: string[];
	slug: string;
	sponsored: boolean;
	tagline: string;
	tags?: string[];
	updatedAt?: string;
}

async function fetchEntry(slug: string): Promise<EntryData | null> {
	await connectMongo();

	const rawEntry = await Entry.findOne({
		kind: "tool",
		slug,
		status: "published",
	}).lean();

	if (!rawEntry) {
		return null;
	}

	const entry = rawEntry as MongoLean;

	let brand: { _id: string; name: string; slug: string; logo?: string } | null =
		null;
	if (entry.brandId) {
		const rawBrand = (await Brand.findById(entry.brandId).lean()) as MongoLean;
		if (rawBrand) {
			brand = {
				_id: rawBrand._id.toString(),
				name: rawBrand.name,
				slug: rawBrand.slug,
				logo: rawBrand.logo,
			};
		}
	}

	return {
		_id: entry._id.toString(),
		kind: entry.kind,
		slug: entry.slug,
		name: entry.name,
		tagline: entry.tagline,
		description: entry.description,
		homepageUrl: entry.homepageUrl,
		repoUrl: entry.repoUrl,
		docsUrl: entry.docsUrl,
		installSnippet: entry.installSnippet,
		categories: entry.categories,
		tags: entry.tags,
		pricing: entry.pricing,
		pricingNotes: entry.pricingNotes,
		priceEstimate: entry.priceEstimate,
		discountCode: entry.discountCode,
		discountValue: entry.discountValue,
		screenshots: entry.screenshots,
		ogImage: entry.ogImage,
		body: entry.body ?? null,
		sponsored: entry.sponsored,
		featured: entry.featured,
		publishedAt: entry.publishedAt?.toISOString(),
		updatedAt: entry.updatedAt?.toISOString(),
		brand,
	};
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
	const entry = await fetchEntry(slug);
	if (!entry) {
		return {};
	}
	return {
		title: `${entry.name} — Update Night`,
		description: entry.tagline,
		openGraph: {
			title: entry.name,
			description: entry.tagline,
		},
		other: {
			"application/ld+json": JSON.stringify({
				"@context": "https://schema.org",
				"@type": "SoftwareApplication",
				name: entry.name,
				description: entry.tagline,
				url: `https://updatenight.com/tools/${entry.slug}`,
				applicationCategory: "DeveloperApplication",
			}),
		},
	};
}

export default async function ToolPage({
	params,
}: {
	params: Promise<{ slug: string }>;
}) {
	const { slug } = await params;
	const entry = await fetchEntry(slug);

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
			<EntryDetailClient entryId={entry._id} />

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
						rel="noopener noreferrer"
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
							rel="noopener noreferrer"
							target="_blank"
						>
							<IconBrandGithub className="size-4" />
							GitHub
						</a>
					)}
					{entry.docsUrl && (
						<a
							className={cn(
								buttonVariants({ variant: "secondary", size: "sm" })
							)}
							href={appendRef(entry.docsUrl)}
							rel="noopener noreferrer"
							target="_blank"
						>
							Docs
						</a>
					)}
					<SavePopover
						alwaysVisible
						entryId={entry._id}
						initialCollectionIds={collectionIds}
						initialSaved={saved}
						initialSaveId={saveId}
						size="md"
					/>
					<ToolDetailClient entryId={entry._id} entryName={entry.name} />
				</div>

				{entry.categories.length > 0 && (
					<div className="mt-3 flex flex-wrap gap-1.5">
						{entry.categories.map((cat) => (
							<Link
								className="inline-flex items-center rounded-full bg-foreground/10 px-2.5 py-0.5 text-foreground/70 text-xs transition-colors hover:bg-foreground/20 hover:text-foreground"
								href={`/tools?category=${encodeURIComponent(cat)}`}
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
		</div>
	);
}
