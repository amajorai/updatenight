import { Link } from "@tanstack/react-router";
import { ExternalLink } from "lucide-react";
import { IconBrandGithub } from "@tabler/icons-react";
import { ImageCarousel } from "@/components/image-carousel";
import { SavePopover } from "@/components/save-popover";
import { buttonVariants } from "@updatenight/ui/components/button";
import { cn } from "@updatenight/ui/lib/utils";
import type { FullEntry } from "@/lib/fetch-entry-preview";

type PartialEntry = Pick<FullEntry, "_id" | "kind" | "slug" | "name" | "tagline" | "ogImage" | "categories">;

function appendRef(url: string): string {
	try {
		const u = new URL(url);
		u.searchParams.set("ref", "updatenight");
		return u.toString();
	} catch {
		return url;
	}
}

export function EntryDetailContent({
	entry,
	loading = false,
	isDialog = false,
}: {
	entry: FullEntry | PartialEntry;
	loading?: boolean;
	isDialog?: boolean;
}) {
	const full = entry as FullEntry;
	const images = [
		...(entry.ogImage ? [entry.ogImage] : []),
		...((full.screenshots ?? [])),
	];

	return (
		<div className="px-6 py-6">
			<div className="mb-6">
				<div className="flex items-start justify-between gap-4">
					<div className="min-w-0">
						<h2 className="font-semibold text-xl text-foreground leading-tight">
							{entry.name}
						</h2>
						<p className="mt-1 text-sm text-foreground/60">{entry.tagline}</p>
					</div>
					{isDialog && (
						<Link
							className="flex flex-shrink-0 items-center gap-1 text-foreground/40 text-xs hover:text-foreground"
							params={{ slug: entry.slug }}
							to={`/${entry.kind}s/$slug` as "/tools/$slug"}
						>
							<ExternalLink className="h-3.5 w-3.5" />
							Full page
						</Link>
					)}
				</div>

				{full.homepageUrl && (
					<div className="mt-4 flex flex-wrap items-center gap-2">
						<a
							className={cn(
								buttonVariants({ variant: "default", size: "sm" }),
								"rounded",
							)}
							href={appendRef(full.homepageUrl)}
							rel="noopener noreferrer"
							target="_blank"
						>
							Visit site
						</a>
						{full.repoUrl && (
							<a
								className={cn(
									buttonVariants({ variant: "secondary", size: "sm" }),
									"rounded",
								)}
								href={appendRef(full.repoUrl)}
								rel="noopener noreferrer"
								target="_blank"
							>
								<IconBrandGithub className="size-4" />
								GitHub
							</a>
						)}
						{full.docsUrl && (
							<a
								className={cn(
									buttonVariants({ variant: "secondary", size: "sm" }),
									"rounded",
								)}
								href={appendRef(full.docsUrl)}
								rel="noopener noreferrer"
								target="_blank"
							>
								Docs
							</a>
						)}
						<SavePopover entryId={entry._id} />
					</div>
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
					<h3 className="mb-2 font-medium text-sm text-foreground">Install</h3>
					<pre className="overflow-x-auto rounded-md bg-foreground/5 px-4 py-3 font-mono text-sm text-foreground/80">
						<code>{full.installSnippet}</code>
					</pre>
				</div>
			)}

			{!loading && full.description && (
				<div className="mb-5">
					<h3 className="mb-2 font-medium text-sm text-foreground">About</h3>
					<p className="whitespace-pre-wrap text-sm text-foreground/70 leading-relaxed">
						{full.description}
					</p>
				</div>
			)}

			{!loading && full.body && (
				<div className="mb-5 space-y-4">
					{full.body.overview && (
						<div>
							<h3 className="mb-2 font-medium text-sm text-foreground">Overview</h3>
							<p className="text-sm text-foreground/70 leading-relaxed">
								{full.body.overview}
							</p>
						</div>
					)}
					{full.body.useCases && (
						<div>
							<h3 className="mb-2 font-medium text-sm text-foreground">Use Cases</h3>
							<p className="text-sm text-foreground/70 leading-relaxed">
								{full.body.useCases}
							</p>
						</div>
					)}
					{full.body.keyFeatures && full.body.keyFeatures.length > 0 && (
						<div>
							<h3 className="mb-2 font-medium text-sm text-foreground">
								Key Features
							</h3>
							<ul className="space-y-1.5">
								{full.body.keyFeatures.map((f) => (
									<li
										className="flex gap-2 text-sm text-foreground/70"
										key={f}
									>
										<span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-foreground/40" />
										{f}
									</li>
								))}
							</ul>
						</div>
					)}
					{full.body.limitations && (
						<div>
							<h3 className="mb-2 font-medium text-sm text-foreground">
								Limitations
							</h3>
							<p className="text-sm text-foreground/70 leading-relaxed">
								{full.body.limitations}
							</p>
						</div>
					)}
					{full.body.gettingStarted && (
						<div>
							<h3 className="mb-2 font-medium text-sm text-foreground">
								Getting Started
							</h3>
							<p className="text-sm text-foreground/70 leading-relaxed">
								{full.body.gettingStarted}
							</p>
						</div>
					)}
				</div>
			)}

			{!loading && entry.categories.length > 0 && (
				<div className="mb-4">
					<h3 className="mb-2 font-medium text-sm text-foreground">Categories</h3>
					<div className="flex flex-wrap gap-1.5">
						{entry.categories.map((cat) => (
							<span
								className="inline-flex items-center rounded bg-foreground/10 px-2 py-0.5 text-foreground/70 text-xs"
								key={cat}
							>
								{cat}
							</span>
						))}
					</div>
				</div>
			)}

			{!loading && (full.discountCode || full.pricingNotes) && (
				<div className="mt-5 rounded-md bg-foreground/5 p-4">
					{full.pricingNotes && (
						<p className="mb-2 text-sm text-foreground/70">{full.pricingNotes}</p>
					)}
					{full.discountCode && (
						<p className="font-mono text-sm text-foreground">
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
