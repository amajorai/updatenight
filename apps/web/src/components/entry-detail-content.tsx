"use client";

import { GithubMark } from "@updatenight/icons/github";
import { Button, buttonVariants } from "@updatenight/ui/components/button";
import { cn } from "@updatenight/ui/lib/utils";
import { X } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { ImageCarousel } from "@/src/components/image-carousel";
import { useModalClose } from "@/src/components/intercepted-modal";
import { SavePopover } from "@/src/components/save-popover";
import type { FullEntry } from "@/src/lib/fetch-entry-preview";
import { categoryHref } from "@/src/lib/kind-path";
import { outboundRel } from "@/src/lib/seo/links";

type PartialEntry = Pick<
	FullEntry,
	"_id" | "kind" | "slug" | "name" | "tagline" | "ogImage" | "categories"
>;

function formatViews(count: number): string {
	if (count >= 1000) {
		return `${(count / 1000).toFixed(count >= 10_000 ? 0 : 1)}k`;
	}
	return String(count);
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

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: entry detail render
export function EntryDetailContent({
	entry,
	loading = false,
	isDialog = false,
	onNavigate,
}: {
	entry: FullEntry | PartialEntry;
	loading?: boolean;
	isDialog?: boolean;
	onNavigate?: () => void;
}) {
	const full = entry as FullEntry;
	const onClose = useModalClose();
	const images = [
		...(entry.ogImage ? [entry.ogImage] : []),
		...(full.screenshots ?? []),
	];

	return (
		<div className="px-6 py-6">
			<div className="mb-6">
				<div className="flex items-start justify-between gap-3">
					<div className="min-w-0">
						<h2 className="font-semibold text-foreground text-xl leading-tight">
							{entry.name}
						</h2>
						<p className="mt-1 text-foreground/60 text-sm">{entry.tagline}</p>
					</div>
					{isDialog && onClose && (
						<Button
							aria-label="Close"
							className="-mt-1 -mr-1 shrink-0 text-foreground/40 hover:text-foreground"
							onClick={onClose}
							size="icon-sm"
							variant="ghost"
						>
							<X className="size-4" />
						</Button>
					)}
				</div>

				{full.homepageUrl && (
					<div className="mt-4 flex flex-wrap items-center gap-2">
						<a
							className={cn(buttonVariants({ variant: "default", size: "sm" }))}
							href={appendRef(full.homepageUrl)}
							rel={outboundRel()}
							target="_blank"
						>
							Visit site
						</a>
						{full.repoUrl && (
							<a
								className={cn(
									buttonVariants({ variant: "secondary", size: "sm" })
								)}
								href={appendRef(full.repoUrl)}
								rel={outboundRel()}
								target="_blank"
							>
								<GithubMark className="size-4" />
								GitHub
							</a>
						)}
						{full.docsUrl && (
							<a
								className={cn(
									buttonVariants({ variant: "secondary", size: "sm" })
								)}
								href={appendRef(full.docsUrl)}
								rel={outboundRel()}
								target="_blank"
							>
								Docs
							</a>
						)}
						<SavePopover entryId={entry._id} />
					</div>
				)}

				{entry.categories.length > 0 && (
					<div className="mt-3 flex flex-wrap gap-1.5">
						{entry.categories.map((cat) => (
							<Link
								className="inline-flex items-center rounded-full bg-foreground/10 px-2.5 py-0.5 text-foreground/70 text-xs transition-colors hover:bg-foreground/20 hover:text-foreground"
								href={categoryHref(entry.kind, cat)}
								key={cat}
							>
								{cat}
							</Link>
						))}
					</div>
				)}

				{full.brand && (
					<Link
						className="mt-3 inline-flex items-center gap-2 text-foreground/60 text-sm transition-colors hover:text-foreground"
						href={`/publishers/${full.brand.slug}`}
						onClick={onNavigate}
					>
						{full.brand.logo && (
							<Image
								alt={full.brand.name}
								className="size-5 rounded-full object-cover"
								height={20}
								src={full.brand.logo}
								width={20}
							/>
						)}
						<span>{full.brand.name}</span>
					</Link>
				)}

				{typeof full.viewCount === "number" && full.viewCount > 0 && (
					<p className="mt-3 flex flex-wrap gap-x-3 text-foreground/40 text-xs">
						<span>{formatViews(full.viewCount)} views</span>
						{typeof full.uniqueViewCount === "number" &&
							full.uniqueViewCount > 0 && (
								<span>{formatViews(full.uniqueViewCount)} unique</span>
							)}
					</p>
				)}
			</div>

			{loading && (
				<div className="space-y-3">
					<div className="h-40 w-full animate-pulse rounded-lg bg-foreground/8" />
					<div className="h-3.5 w-3/4 animate-pulse rounded bg-foreground/8" />
					<div className="h-3.5 w-1/2 animate-pulse rounded bg-foreground/8" />
					<div className="h-3.5 w-2/3 animate-pulse rounded bg-foreground/8" />
				</div>
			)}

			{!loading && images.length > 0 && (
				<div className="mb-6">
					<ImageCarousel images={images} name={entry.name} />
				</div>
			)}

			{!loading && full.installSnippet && (
				<div className="mb-5">
					<h3 className="mb-2 font-medium text-foreground text-sm">Install</h3>
					<pre className="overflow-x-auto rounded-md bg-foreground/5 px-4 py-3 font-mono text-foreground/80 text-sm">
						<code>{full.installSnippet}</code>
					</pre>
				</div>
			)}

			{!loading && full.description && (
				<div className="mb-5">
					<h3 className="mb-2 font-medium text-foreground text-sm">About</h3>
					<p className="whitespace-pre-wrap text-foreground/70 text-sm leading-relaxed">
						{full.description}
					</p>
				</div>
			)}

			{!loading && full.body && (
				<div className="mb-5 space-y-4">
					{full.body.overview && (
						<div>
							<h3 className="mb-2 font-medium text-foreground text-sm">
								Overview
							</h3>
							<p className="text-foreground/70 text-sm leading-relaxed">
								{full.body.overview}
							</p>
						</div>
					)}
					{full.body.useCases && (
						<div>
							<h3 className="mb-2 font-medium text-foreground text-sm">
								Use Cases
							</h3>
							<p className="text-foreground/70 text-sm leading-relaxed">
								{full.body.useCases}
							</p>
						</div>
					)}
					{full.body.keyFeatures && full.body.keyFeatures.length > 0 && (
						<div>
							<h3 className="mb-2 font-medium text-foreground text-sm">
								Key Features
							</h3>
							<ul className="space-y-1.5">
								{full.body.keyFeatures.map((f) => (
									<li className="flex gap-2 text-foreground/70 text-sm" key={f}>
										<span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-foreground/40" />
										{f}
									</li>
								))}
							</ul>
						</div>
					)}
					{full.body.limitations && (
						<div>
							<h3 className="mb-2 font-medium text-foreground text-sm">
								Limitations
							</h3>
							<p className="text-foreground/70 text-sm leading-relaxed">
								{full.body.limitations}
							</p>
						</div>
					)}
					{full.body.gettingStarted && (
						<div>
							<h3 className="mb-2 font-medium text-foreground text-sm">
								Getting Started
							</h3>
							<p className="text-foreground/70 text-sm leading-relaxed">
								{full.body.gettingStarted}
							</p>
						</div>
					)}
				</div>
			)}

			{!loading && (full.discountCode || full.pricingNotes) && (
				<div className="mt-5 rounded-md bg-foreground/5 p-4">
					{full.pricingNotes && (
						<p className="mb-2 text-foreground/70 text-sm">
							{full.pricingNotes}
						</p>
					)}
					{full.discountCode && (
						<p className="font-mono text-foreground text-sm">
							Code: <strong>{full.discountCode}</strong>
							{full.discountValue && (
								<span className="ml-2 text-foreground/50">
									({full.discountValue})
								</span>
							)}
						</p>
					)}
				</div>
			)}
		</div>
	);
}
