import type { ComponentPreview as PreviewDefinition } from "@updatenight/types";
import { Badge } from "@updatenight/ui/components/badge";
import { buttonVariants } from "@updatenight/ui/components/button";
import { ArrowUpRight, Boxes, FolderOpen } from "lucide-react";
import Link from "next/link";
import { CartActionButton } from "@/src/components/cart-action-button";
import { ComponentPreview } from "@/src/components/component-preview";
import { SavePopover } from "@/src/components/save-popover";

export interface ComponentLibraryCardData {
	_id: string;
	categories: string[];
	componentCount: number;
	description?: string;
	name: string;
	ogImage?: string;
	slug: string;
	tagline: string;
}

export interface ComponentCardData {
	_id: string;
	autoPlayPreview?: boolean;
	categories: string[];
	componentLibrarySlug: string;
	componentPreview?: PreviewDefinition;
	componentSlug: string;
	description?: string;
	docsUrl?: string;
	homepageUrl?: string;
	name: string;
	ogImage?: string;
	repoUrl?: string;
	screenshots?: string[];
	tagline: string;
	tags?: string[];
}

export function ComponentLibraryGrid({
	libraries,
}: {
	libraries: ComponentLibraryCardData[];
}) {
	if (libraries.length === 0) {
		return (
			<div className="rounded-2xl border border-border border-dashed px-6 py-16 text-center">
				<FolderOpen
					aria-hidden="true"
					className="mx-auto mb-4 size-8 text-muted-foreground/50"
				/>
				<h2 className="font-medium text-lg">No component libraries yet</h2>
				<p className="mx-auto mt-2 max-w-md text-muted-foreground text-sm">
					Libraries will appear here with their individual components, previews,
					and source links.
				</p>
			</div>
		);
	}

	return (
		<div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
			{libraries.map((library) => (
				<article
					className="group relative overflow-hidden rounded-2xl border border-border bg-card transition-colors hover:border-foreground/20 hover:bg-foreground/[0.02]"
					key={library._id}
				>
					<Link
						className="block"
						href={`/libraries/${encodeURIComponent(library.slug)}`}
					>
						<div className="relative flex h-36 items-center justify-center overflow-hidden bg-muted/60">
							{library.ogImage ? (
								// biome-ignore lint/performance/noImgElement: catalog cover image comes from library metadata
								// biome-ignore lint/correctness/useImageSize: cover image fills the card
								<img
									alt=""
									aria-hidden="true"
									className="absolute inset-0 size-full object-cover opacity-55 transition-transform duration-500 group-hover:scale-105"
									src={library.ogImage}
								/>
							) : (
								<div className="flex size-14 items-center justify-center rounded-2xl border border-border bg-background/80 font-semibold text-2xl text-foreground/70 shadow-sm">
									{library.name.slice(0, 1)}
								</div>
							)}
							<span className="absolute right-4 bottom-4 inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-background/85 px-2.5 py-1 text-foreground/70 text-xs backdrop-blur">
								<Boxes aria-hidden="true" className="size-3.5" />
								{library.componentCount} components
							</span>
						</div>
						<div className="p-5">
							<div className="flex items-start justify-between gap-3">
								<div>
									<h2 className="font-semibold text-lg tracking-tight">
										{library.name}
									</h2>
									<p className="mt-1 line-clamp-2 text-muted-foreground text-sm">
										{library.tagline}
									</p>
								</div>
								<ArrowUpRight
									aria-hidden="true"
									className="mt-1 size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
								/>
							</div>
							{library.categories.length > 0 && (
								<div className="mt-4 flex flex-wrap gap-1.5">
									{library.categories.slice(0, 3).map((category) => (
										<Badge key={category} variant="secondary">
											{category}
										</Badge>
									))}
								</div>
							)}
						</div>
					</Link>
					<div className="absolute top-3 right-3 z-10">
						<CartActionButton
							iconOnly
							item={{
								href: `/libraries/${encodeURIComponent(library.slug)}`,
								id: `component-library:${library._id}`,
								kind: "component-library",
								name: library.name,
								tagline: library.tagline,
							}}
						/>
					</div>
				</article>
			))}
		</div>
	);
}

export function ComponentCard({ component }: { component: ComponentCardData }) {
	const href = `/libraries/${encodeURIComponent(component.componentLibrarySlug)}/${encodeURIComponent(component.componentSlug)}`;
	const fallbackImage = component.ogImage ?? component.screenshots?.[0];

	return (
		<article className="group/component mb-4 break-inside-avoid overflow-hidden rounded-2xl border border-border bg-card shadow-sm transition-colors hover:border-foreground/20">
			<div className="relative border-border/70 border-b bg-muted/35 p-3">
				<div className="overflow-hidden rounded-xl border border-border/60 bg-background">
					<ComponentPreview
						autoPlay={component.autoPlayPreview}
						fallbackImage={fallbackImage}
						name={component.name}
						preview={component.componentPreview}
					/>
				</div>
				<div className="absolute top-5 right-5 flex items-center gap-1">
					<CartActionButton
						iconOnly
						item={{
							href,
							id: `component:${component._id}`,
							kind: "component",
							name: component.name,
							tagline: component.tagline,
						}}
					/>
					<SavePopover entryId={component._id} ogImage={fallbackImage} />
				</div>
			</div>
			<div className="p-4">
				<div className="flex items-start justify-between gap-3">
					<div className="min-w-0">
						<Link
							className="font-semibold text-foreground text-sm tracking-tight hover:text-foreground/70"
							href={href}
						>
							{component.name}
						</Link>
						<p className="mt-1 line-clamp-2 text-muted-foreground text-xs leading-relaxed">
							{component.tagline}
						</p>
					</div>
					<Link
						aria-label={`Open ${component.name} preview`}
						className="shrink-0 rounded-full p-1.5 text-muted-foreground transition-colors hover:bg-foreground/5 hover:text-foreground"
						href={href}
					>
						<ArrowUpRight aria-hidden="true" className="size-4" />
					</Link>
				</div>
				{component.categories.length > 0 && (
					<div className="mt-3 flex flex-wrap gap-1.5">
						{component.categories.slice(0, 3).map((category) => (
							<Badge key={category} variant="outline">
								{category}
							</Badge>
						))}
					</div>
				)}
				<Link
					className={`${buttonVariants({ variant: "ghost", size: "sm" })} mt-3 h-8 w-full justify-between px-2 text-muted-foreground text-xs`}
					href={href}
				>
					Open component page{" "}
					<ArrowUpRight aria-hidden="true" className="size-3.5" />
				</Link>
			</div>
		</article>
	);
}

export function ComponentMasonryGallery({
	components,
}: {
	components: ComponentCardData[];
}) {
	if (components.length === 0) {
		return (
			<div className="rounded-2xl border border-border border-dashed px-6 py-16 text-center">
				<Boxes
					aria-hidden="true"
					className="mx-auto mb-4 size-8 text-muted-foreground/50"
				/>
				<h2 className="font-medium text-lg">
					No components in this library yet
				</h2>
				<p className="mx-auto mt-2 max-w-md text-muted-foreground text-sm">
					Add component pages with a live demo or preview media to fill this
					gallery.
				</p>
			</div>
		);
	}

	return (
		<div className="columns-1 gap-4 sm:columns-2 xl:columns-3 2xl:columns-4">
			{components.map((component) => (
				<ComponentCard component={component} key={component._id} />
			))}
		</div>
	);
}
