import { buttonVariants } from "@updatenight/ui/components/button";
import { cn } from "@updatenight/ui/lib/utils";
import { ArrowLeft, Code2, ExternalLink } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ComponentMasonryGallery } from "@/src/components/component-gallery";
import { PageHeader } from "@/src/components/page-header";
import { SavePopover } from "@/src/components/save-popover";
import {
	fetchComponentLibrary,
	fetchComponentsForLibrary,
	mapComponentRecord,
} from "@/src/lib/component-library-data";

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
		return {};
	}

	return {
		title: `${library.name} components — Update Night`,
		description: library.tagline,
		alternates: { canonical: `/libraries/${encodeURIComponent(library.slug)}` },
		openGraph: {
			type: "website",
			title: `${library.name} components`,
			description: library.tagline,
			url: `/libraries/${encodeURIComponent(library.slug)}`,
			images: library.ogImage ? [library.ogImage] : [],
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

	return (
		<main className="container mx-auto max-w-6xl px-4 py-8">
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
							rel="noopener noreferrer"
							target="_blank"
						>
							<ExternalLink data-icon="inline-start" />
							Visit library
						</a>
					)}
					<SavePopover alwaysVisible entryId={library._id} size="md" />
				</div>
			</div>

			<section className="mb-8 rounded-2xl border border-border bg-card p-6 sm:p-8">
				<div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
					<div className="max-w-3xl">
						<p className="mb-2 text-muted-foreground text-xs uppercase tracking-[0.18em]">
							Component library
						</p>
						<PageHeader
							className="mb-3"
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
						rel="noopener noreferrer"
						target="_blank"
					>
						<Code2 className="size-3.5" />
						Source
					</a>
				)}
			</div>
			<ComponentMasonryGallery components={components} />
		</main>
	);
}
