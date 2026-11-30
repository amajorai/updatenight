import { buttonVariants } from "@updatenight/ui/components/button";
import { cn } from "@updatenight/ui/lib/utils";
import { ArrowLeft, Code2, ExternalLink } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ComponentMasonryGallery } from "@/src/components/component-gallery";
import { JsonLd } from "@/src/components/json-ld";
import { PageHeader } from "@/src/components/page-header";
import { PageShell } from "@/src/components/page-shell";
import { SavePopover } from "@/src/components/save-popover";
import { ListingShareExtras } from "@/src/components/share/listing-share-extras";
import { PageShare } from "@/src/components/share/page-share";
import {
	fetchComponentLibrary,
	fetchComponentsForLibrary,
	mapComponentRecord,
} from "@/src/lib/component-library-data";
import { breadcrumbJsonLd, entryJsonLd } from "@/src/lib/json-ld";
import { outboundRel } from "@/src/lib/seo/links";
import { NOT_FOUND_METADATA } from "@/src/lib/site";

function appendRef(url: string): string {
	try {
		const parsed = new URL(url);
		parsed.searchParams.set("ref", "updatenight");
		return parsed.toString();
	} catch {
		return url;
	}
}

export async function generateMetadata({
	params,
}: {
	params: Promise<{ slug: string }>;
}): Promise<Metadata> {
	const { slug } = await params;
	const library = await fetchComponentLibrary(slug);
	if (!library) {
		return NOT_FOUND_METADATA;
	}

	const image = `/og/library/${encodeURIComponent(library.slug)}`;
	return {
		title: `${library.name} components`,
		description: library.tagline,
		alternates: { canonical: `/libraries/${encodeURIComponent(library.slug)}` },
		openGraph: {
			type: "website",
			title: `${library.name} components`,
			description: library.tagline,
			url: `/libraries/${encodeURIComponent(library.slug)}`,
			images: [{ url: image, width: 1200, height: 630, alt: library.name }],
		},
		twitter: {
			card: "summary_large_image",
			title: `${library.name} components`,
			description: library.tagline,
			images: [image],
		},
	};
}

export default async function ComponentLibraryPage({
	params,
}: {
	params: Promise<{ slug: string }>;
}) {
	const { slug } = await params;
	const [library, componentRecords] = await Promise.all([
		fetchComponentLibrary(slug),
		fetchComponentsForLibrary(slug),
	]);

	if (!library) {
		notFound();
	}

	const components = componentRecords.map((entry) =>
		mapComponentRecord(entry, library.slug)
	);

	const path = `/libraries/${encodeURIComponent(library.slug)}`;

	return (
		<PageShell>
			<JsonLd
				data={[
					entryJsonLd({
						type: "SoftwareSourceCode",
						name: library.name,
						description: library.tagline,
						path,
						image: `/og/library/${encodeURIComponent(library.slug)}`,
						codeRepository: library.repoUrl,
					}),
					breadcrumbJsonLd([
						{ name: "Home", path: "/" },
						{ name: "Components", path: "/libraries" },
						{ name: library.name, path },
					]),
				]}
			/>
			<div className="mb-6 flex flex-wrap items-center justify-between gap-3">
				<Link
					className={cn(
						buttonVariants({ variant: "ghost", size: "sm" }),
						"-ml-2 text-muted-foreground"
					)}
					href="/libraries"
				>
					<ArrowLeft data-icon="inline-start" />
					Component libraries
				</Link>
				<div className="flex items-center gap-2">
					{library.homepageUrl && (
						<a
							className={buttonVariants({ variant: "outline", size: "sm" })}
							href={appendRef(library.homepageUrl)}
							rel={outboundRel()}
							target="_blank"
						>
							<ExternalLink data-icon="inline-start" />
							Visit library
						</a>
					)}
					<SavePopover entryId={library._id} size="md" />
					<PageShare
						count={{ kind: "library", slug: library.slug }}
						kind="library"
						path={path}
						tagline={library.tagline}
						title={library.name}
					/>
				</div>
			</div>

			<section className="mb-8 rounded-2xl border border-border bg-card p-6 sm:p-8">
				<div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
					<div className="max-w-3xl">
						<PageHeader
							className="mb-3"
							eyebrow="Component library"
							subtitle={library.tagline}
							title={library.name}
						/>
						{library.description && (
							<p className="max-w-2xl text-muted-foreground text-sm leading-relaxed">
								{library.description}
							</p>
						)}
					</div>
					<div className="shrink-0 rounded-xl bg-muted/60 px-4 py-3 text-center">
						<div className="font-semibold text-2xl tabular-nums">
							{components.length}
						</div>
						<div className="mt-0.5 text-muted-foreground text-xs">
							previewable components
						</div>
					</div>
				</div>
				{library.tags.length > 0 && (
					<div className="mt-5 flex flex-wrap gap-2">
						{library.tags.slice(0, 8).map((tag) => (
							<span
								className="rounded-full border border-border px-2.5 py-1 text-muted-foreground text-xs"
								key={tag}
							>
								{tag}
							</span>
						))}
					</div>
				)}
			</section>

			<div className="mb-4 flex items-end justify-between gap-3">
				<div>
					<h2 className="font-semibold text-lg tracking-tight">
						Browse components
					</h2>
					<p className="mt-1 text-muted-foreground text-sm">
						Try each one here, then open its own page for details and code
						links.
					</p>
				</div>
				{library.repoUrl && (
					<a
						className="inline-flex items-center gap-1.5 text-muted-foreground text-xs hover:text-foreground"
						href={appendRef(library.repoUrl)}
						rel={outboundRel()}
						target="_blank"
					>
						<Code2 className="size-3.5" />
						Source
					</a>
				)}
			</div>
			<ComponentMasonryGallery components={components} />
			<ListingShareExtras
				className="mt-10 border-border/60 border-t pt-6"
				kind="library"
				name={library.name}
				slug={library.slug}
				tagline={library.tagline}
			/>
		</PageShell>
	);
}
