import { Link, createFileRoute, notFound, useRouter } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { useEffect } from "react";
import { trackView } from "@/lib/track-view";

import { EntryMeta } from "@updatenight/ui/components/entry-meta";
import { ImageCarousel } from "@updatenight/ui/components/image-carousel";
import { RequestUpdateButton } from "@/components/request-update-button";
import { SavePopover } from "@/components/save-popover";
import { fetchSaveStatus } from "@/lib/save-actions";

import { ChevronLeftIcon } from "lucide-react";
import { GithubMark } from "@updatenight/icons/github";
import { Button, buttonVariants } from "@updatenight/ui/components/button";
import { cn } from "@updatenight/ui/lib/utils";
import { SITE_URL } from "@/lib/site";

const fetchEntry = createServerFn({ method: "GET" })
	.inputValidator(
		(data: { kind: "tool" | "skill" | "mcp"; slug: string }) => data,
	)
	.handler(async ({ data }) => {
		const { connectMongo, Entry, Brand } = await import("@updatenight/db");
		await connectMongo();
		const rawEntry = await Entry.findOne({
			kind: data.kind,
			slug: data.slug,
			status: "published",
		}).lean();
		if (!rawEntry) {
			return null;
		}
		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
		const entry = rawEntry as any;

		let brand: { _id: string; name: string; slug: string; logo?: string } | null = null;
		if (entry.brandId) {
			// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
			const rawBrand = await Brand.findById(entry.brandId).lean() as any;
			if (rawBrand) {
				brand = { _id: rawBrand._id.toString(), name: rawBrand.name, slug: rawBrand.slug, logo: rawBrand.logo };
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
	});


function appendRef(url: string): string {
	try {
		const u = new URL(url);
		u.searchParams.set("ref", "updatenight");
		return u.toString();
	} catch {
		return url;
	}
}

export const Route = createFileRoute("/skills/$slug")({
	loader: async ({ params }) => {
		const entry = await fetchEntry({
			data: { kind: "skill", slug: params.slug },
		});
		if (!entry) {
			throw notFound();
		}
		const { saved, saveId, collectionIds } = await fetchSaveStatus({ data: { entryId: entry._id } });
		return { entry, saved, saveId, collectionIds };
	},
	head: ({ loaderData }) => ({
		meta: loaderData
			? [
					{ title: `${loaderData.entry.name} — Update Night` },
					{ name: "description", content: loaderData.entry.tagline },
					{ property: "og:title", content: loaderData.entry.name },
					{ property: "og:description", content: loaderData.entry.tagline },
				]
			: [],
		scripts: loaderData
			? [
					{
						type: "application/ld+json",
						children: JSON.stringify({
							"@context": "https://schema.org",
							"@type": "SoftwareApplication",
							name: loaderData.entry.name,
							description: loaderData.entry.tagline,
							url: `${SITE_URL}/skills/${loaderData.entry.slug}`,
							applicationCategory: "DeveloperApplication",
						}),
					},
				]
			: [],
	}),
	component: EntryDetailPage,
	notFoundComponent: () => (
		<div className="container mx-auto max-w-4xl px-4 py-16 text-sm text-foreground/50">
			Skill not found.
		</div>
	),
});

function EntryDetailPage() {
	const { entry, saved, saveId, collectionIds } = Route.useLoaderData();
	const router = useRouter();

	useEffect(() => {
		trackView({ data: { entryId: entry._id } });
	}, [entry._id]);

	const images = [
		...(entry.ogImage ? [entry.ogImage] : []),
		...(entry.screenshots ?? []),
	];

	return (
		<div className="container mx-auto max-w-4xl px-4 py-8">
			<Button
				variant="ghost"
				className="mb-6 gap-1 px-0 text-foreground/50 hover:text-foreground hover:bg-transparent"
				onClick={() => router.history.back()}
			>
				<ChevronLeftIcon className="size-4" />
				Back
			</Button>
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
							className={cn(buttonVariants({ variant: "secondary", size: "sm" }))}
							href={appendRef(entry.repoUrl)}
							rel="noopener noreferrer"
							target="_blank"
						>
							<GithubMark className="size-4" />
							GitHub
						</a>
					)}
					{entry.docsUrl && (
						<a
							className={cn(buttonVariants({ variant: "secondary", size: "sm" }))}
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
						initialSaveId={saveId}
						initialSaved={saved}
						name={entry.name}
						size="md"
					/>
					<RequestUpdateButton entryId={entry._id} entryName={entry.name} />
				</div>
				{entry.categories.length > 0 && (
					<div className="mt-3 flex flex-wrap gap-1.5">
						{entry.categories.map((cat: string) => (
							<Link
								className="inline-flex items-center rounded-full bg-foreground/10 px-2.5 py-0.5 text-foreground/70 text-xs hover:bg-foreground/20 hover:text-foreground transition-colors"
								key={cat}
								search={{ category: cat }}
								to="/skills/"
							>
								{cat}
							</Link>
						))}
					</div>
				)}
				<EntryMeta brandBasePath="/brands" entry={entry} />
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
					<pre className="overflow-x-auto rounded-md bg-foreground/5 px-4 py-3 font-mono text-sm text-foreground/80">
						<code>{entry.installSnippet}</code>
					</pre>
				</div>
			)}

			{entry.description && (
				<div className="mb-6">
					<h2 className="mb-2 font-medium text-base text-foreground">
						About
					</h2>
					<p className="whitespace-pre-wrap text-base text-foreground/70 leading-relaxed">
						{entry.description}
					</p>
				</div>
			)}


			{entry.body && (
				<div className="mb-6 space-y-5">
					{entry.body.overview && (
						<div>
							<h2 className="mb-2 font-medium text-base text-foreground">
								Overview
							</h2>
							<p className="text-base text-foreground/70 leading-relaxed">
								{entry.body.overview}
							</p>
						</div>
					)}
					{entry.body.useCases && (
						<div>
							<h2 className="mb-2 font-medium text-base text-foreground">
								Use Cases
							</h2>
							<p className="text-base text-foreground/70 leading-relaxed">
								{entry.body.useCases}
							</p>
						</div>
					)}
					{entry.body.keyFeatures && entry.body.keyFeatures.length > 0 && (
						<div>
							<h2 className="mb-2 font-medium text-base text-foreground">
								Key Features
							</h2>
							<ul className="space-y-1">
								{entry.body.keyFeatures.map((f: string) => (
									<li className="flex gap-2 text-base text-foreground/70" key={f}>
										<span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-muted-foreground/50" />
										{f}
									</li>
								))}
							</ul>
						</div>
					)}
					{entry.body.limitations && (
						<div>
							<h2 className="mb-2 font-medium text-base text-foreground">
								Limitations
							</h2>
							<p className="text-base text-foreground/70 leading-relaxed">
								{entry.body.limitations}
							</p>
						</div>
					)}
					{entry.body.gettingStarted && (
						<div>
							<h2 className="mb-2 font-medium text-base text-foreground">
								Getting Started
							</h2>
							<p className="text-base text-foreground/70 leading-relaxed">
								{entry.body.gettingStarted}
							</p>
						</div>
					)}
				</div>
			)}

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
