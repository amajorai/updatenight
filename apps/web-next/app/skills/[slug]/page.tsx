import { IconBrandGithub } from "@tabler/icons-react";
import { buttonVariants } from "@updatenight/ui/components/button";
import { cn } from "@updatenight/ui/lib/utils";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EntryDetailClient } from "@/src/components/entry-detail-client";
import { EntryMeta } from "@/src/components/entry-meta";

// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
type MongoLean = any;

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
	const { connectMongo, Entry, Brand } = await import("@updatenight/db");
	await connectMongo();

	const rawEntry = await Entry.findOne({
		kind: "skill",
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

interface EntryBody {
	gettingStarted?: string;
	keyFeatures?: string[];
	limitations?: string;
	overview?: string;
	useCases?: string;
}

function BodySection({
	title,
	children,
}: {
	title: string;
	children: React.ReactNode;
}) {
	return (
		<div>
			<h2 className="mb-2 font-medium text-base text-foreground">{title}</h2>
			{children}
		</div>
	);
}

function EntryBody({ body }: { body: EntryBody }) {
	return (
		<div className="mb-6 space-y-5">
			{body.overview && (
				<BodySection title="Overview">
					<p className="text-base text-foreground/70 leading-relaxed">
						{body.overview}
					</p>
				</BodySection>
			)}
			{body.useCases && (
				<BodySection title="Use Cases">
					<p className="text-base text-foreground/70 leading-relaxed">
						{body.useCases}
					</p>
				</BodySection>
			)}
			{body.keyFeatures && body.keyFeatures.length > 0 && (
				<BodySection title="Key Features">
					<ul className="space-y-1">
						{body.keyFeatures.map((f) => (
							<li className="flex gap-2 text-base text-foreground/70" key={f}>
								<span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-muted-foreground/50" />
								{f}
							</li>
						))}
					</ul>
				</BodySection>
			)}
			{body.limitations && (
				<BodySection title="Limitations">
					<p className="text-base text-foreground/70 leading-relaxed">
						{body.limitations}
					</p>
				</BodySection>
			)}
			{body.gettingStarted && (
				<BodySection title="Getting Started">
					<p className="text-base text-foreground/70 leading-relaxed">
						{body.gettingStarted}
					</p>
				</BodySection>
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
				url: `https://updatenight.com/skills/${entry.slug}`,
				applicationCategory: "DeveloperApplication",
			}),
		},
	};
}

export default async function SkillPage({
	params,
}: {
	params: Promise<{ slug: string }>;
}) {
	const { slug } = await params;
	const entry = await fetchEntry(slug);

	if (!entry) {
		notFound();
	}

	const images = [
		...(entry.ogImage ? [entry.ogImage] : []),
		...(entry.screenshots ?? []),
	];

	return (
		<div className="container mx-auto max-w-4xl px-4 py-8">
			<EntryDetailClient entryId={entry._id} />

			<div className="mb-8">
				<div className="mb-3 flex items-start gap-4">
					<div className="flex-1">
						<h1 className="mb-2 font-medium text-3xl text-foreground">
							{entry.name}
						</h1>
						<p className="font-medium text-3xl text-foreground/40 leading-relaxed">
							{entry.tagline}
						</p>
					</div>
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
				</div>
				{entry.categories.length > 0 && (
					<div className="mt-3 flex flex-wrap gap-1.5">
						{entry.categories.map((cat: string) => (
							<Link
								className="inline-flex items-center rounded-full bg-foreground/10 px-2.5 py-0.5 text-foreground/70 text-xs transition-colors hover:bg-foreground/20 hover:text-foreground"
								href={`/skills?category=${encodeURIComponent(cat)}`}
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
					<p className="text-foreground/50 text-sm">
						{images.length} image{images.length === 1 ? "" : "s"} available
					</p>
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
