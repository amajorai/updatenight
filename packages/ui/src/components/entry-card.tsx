import type { CatalogEntryKind, PricingTier } from "@updatenight/types";
import {
	getComponentLibraryHref,
	getComponentPageHref,
} from "@updatenight/types/component-library";
import { LocalTime } from "@updatenight/ui/components/time-zone";
import { toValidDate } from "@updatenight/ui/lib/time-zone";
import { ArrowUpRight } from "lucide-react";
import type * as React from "react";
import { entryLogoSrc } from "../lib/entry-logo";
import { cn } from "../lib/utils";
import { EntryBadge } from "./entry-badge";
import {
	EntryLogoTile,
	githubRepoFromImage,
	MediaPill,
	RepoTile,
} from "./entry-card-media";

export type EntryCardLayout = "grid" | "row" | "compact";

export interface EntryCardEntry {
	_id: string;
	categories?: string[];
	componentLibrarySlug?: string;
	componentSlug?: string;
	featured?: boolean;
	/** The entry's repository. Its owner's avatar stands in for a logo. */
	github?: { repo: { owner: string } };
	kind: CatalogEntryKind;
	/** The entry's own logo, drawn when its publisher has none. */
	logo?: string;
	name: string;
	ogImage?: string;
	pricing?: PricingTier;
	screenshots?: string[];
	slug: string;
	sponsored?: boolean;
	tagline?: string;
}

export interface EntryCardPublisher {
	logo?: string;
	name: string;
	slug?: string;
	verified?: boolean;
}

/** Props every link component passed to the card must accept. */
export interface EntryCardLinkProps {
	children?: React.ReactNode;
	className?: string;
	href: string;
}

/** Props every image component passed to the card must accept. */
export interface EntryCardImageProps {
	alt: string;
	className?: string;
	height: number;
	sizes?: string;
	src: string;
	width: number;
}

export interface EntryCardProps {
	/** Card actions (Save, menu). Rendered above the stretched link. */
	actions?: React.ReactNode;
	/** Extra badges after the kind and pricing badges. */
	badges?: React.ReactNode;
	className?: string;
	entry: EntryCardEntry;
	/** Heading level of the title. Defaults to h3. */
	headingLevel?: "h2" | "h3" | "h4";
	href?: string;
	imageComponent?: React.ElementType<EntryCardImageProps>;
	/** Overrides the kind badge text, for example "Publisher". */
	kindLabel?: string;
	layout?: EntryCardLayout;
	linkComponent?: React.ElementType<EntryCardLinkProps>;
	/** Replaces the default image, for example with a live component preview. */
	media?: React.ReactNode;
	publisher?: EntryCardPublisher | null;
	/** When the community shared the entry. Shown in the row layout. */
	sharedAt?: string | Date | null;
	/** Hides the pricing badge for things without pricing (publishers). */
	showPricing?: boolean;
}

export function resolveEntryHref(
	entry: Pick<
		EntryCardEntry,
		"kind" | "slug" | "componentLibrarySlug" | "componentSlug"
	>
): string {
	switch (entry.kind) {
		case "component-library":
			return getComponentLibraryHref(entry.slug);
		case "component":
			return entry.componentLibrarySlug && entry.componentSlug
				? getComponentPageHref(entry.componentLibrarySlug, entry.componentSlug)
				: "/libraries";
		case "tool":
			return `/tools/${entry.slug}`;
		case "skill":
			return `/skills/${entry.slug}`;
		case "mcp":
			return `/mcp/${entry.slug}`;
		default: {
			const exhaustiveKind: never = entry.kind;
			return exhaustiveKind;
		}
	}
}

/**
 * Name tile shown when an entry has no image or its image fails. A narrow tile
 * has smaller type, and a name without spaces breaks before it is cut off.
 */
export function EntryCardPlaceholder({
	name,
	className,
}: {
	name: string;
	className?: string;
}) {
	return (
		<div
			aria-hidden="true"
			className={cn(
				"@container flex size-full items-center justify-center bg-frame text-center font-display text-frame-ink/80 leading-none tracking-[-0.01em]",
				className
			)}
		>
			<span className="@min-[200px]:mx-6 mx-3 line-clamp-2 break-words @min-[200px]:text-3xl text-[22px]">
				{name}
			</span>
		</div>
	);
}

function DefaultMedia({
	entry,
	imageComponent: ImageComponent = "img",
	sizes,
}: {
	entry: EntryCardEntry;
	imageComponent?: React.ElementType<EntryCardImageProps>;
	sizes: string;
}) {
	const src = entry.ogImage ?? entry.screenshots?.[0];
	if (!src) {
		return <EntryCardPlaceholder name={entry.name} />;
	}
	const repo = githubRepoFromImage(src);
	if (repo) {
		return <RepoTile name={entry.name} repo={repo} />;
	}
	return (
		<ImageComponent
			alt=""
			className="size-full object-cover object-top"
			height={180}
			sizes={sizes}
			src={src}
			width={320}
		/>
	);
}

function TitleLink({
	href,
	name,
	linkComponent: LinkComponent = "a",
}: {
	href: string;
	name: string;
	linkComponent?: React.ElementType<EntryCardLinkProps>;
}) {
	return (
		<LinkComponent
			className="rounded-sm underline-offset-2 outline-none after:absolute after:inset-0 after:z-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset group-hover/card:underline"
			href={href}
		>
			{name}
		</LinkComponent>
	);
}

function PublisherLine({
	publisher,
	imageComponent: ImageComponent = "img",
	className,
}: {
	publisher: EntryCardPublisher;
	imageComponent?: React.ElementType<EntryCardImageProps>;
	className?: string;
}) {
	return (
		<p
			className={cn(
				"flex min-w-0 items-center gap-1.5 text-muted-foreground text-xs",
				className
			)}
		>
			{publisher.logo && (
				<ImageComponent
					alt=""
					className="size-3.5 shrink-0 rounded-full object-cover"
					height={14}
					sizes="14px"
					src={publisher.logo}
					width={14}
				/>
			)}
			<span className="truncate">{publisher.name}</span>
			{publisher.verified && (
				<EntryBadge className="h-4 px-1.5" variant="verified" />
			)}
		</p>
	);
}

function Badges({
	entry,
	extra,
	kindLabel,
	showPricing,
}: {
	entry: EntryCardEntry;
	extra?: React.ReactNode;
	kindLabel?: string;
	showPricing: boolean;
}) {
	return (
		<>
			{entry.sponsored && <EntryBadge variant="sponsored" />}
			{entry.featured && <EntryBadge variant="featured" />}
			{kindLabel ? (
				<span className="inline-flex h-5 shrink-0 items-center whitespace-nowrap rounded-full border border-border bg-background/60 px-2 font-medium text-foreground text-xs leading-none">
					{kindLabel}
				</span>
			) : (
				<EntryBadge kind={entry.kind} variant="kind" />
			)}
			{showPricing && entry.pricing && (
				<EntryBadge pricing={entry.pricing} variant="pricing" />
			)}
			{extra}
		</>
	);
}

/** Sits above the stretched title link so the buttons get the clicks. */
const ACTION_SLOT = "relative z-10 flex shrink-0 items-center gap-0.5";

/**
 * The picture of a gallery card (entries, news, projects): 1.91:1 and edge to
 * edge, with no frame around it. The fill shows only while the picture loads.
 */
export const CARD_PICTURE =
	"relative isolate aspect-[40/21] overflow-hidden rounded-2xl bg-frame shadow-[0_1px_2px_rgb(0_0_0/0.05),0_12px_28px_-18px_rgb(0_0_0/0.35)]";

const CARD_SURFACE =
	"group/card relative rounded-xl border border-border bg-card text-card-foreground transition-colors hover:bg-accent";

/**
 * The one card for catalog entries. The title is the only link and stretches
 * over the card, so a card is one tab stop plus its action buttons.
 */
export function EntryCard({
	actions,
	badges: extraBadges,
	className,
	entry,
	headingLevel = "h3",
	href,
	imageComponent,
	kindLabel,
	layout = "grid",
	linkComponent,
	media,
	publisher,
	sharedAt,
	showPricing = true,
}: EntryCardProps) {
	const cardHref = href ?? resolveEntryHref(entry);
	const Heading = headingLevel;
	const title = (
		<TitleLink
			href={cardHref}
			linkComponent={linkComponent}
			name={entry.name}
		/>
	);
	const actionSlot = actions ? (
		<div className={ACTION_SLOT}>{actions}</div>
	) : null;
	const badges = (
		<Badges
			entry={entry}
			extra={extraBadges}
			kindLabel={kindLabel}
			showPricing={showPricing}
		/>
	);

	if (layout === "compact") {
		return (
			<article
				className={cn(CARD_SURFACE, "flex items-center gap-3 p-2", className)}
				data-hold-menu=""
				data-layout="compact"
			>
				<div className="min-w-0 flex-1">
					<Heading className="truncate font-medium text-foreground text-sm">
						{title}
					</Heading>
					<div className="mt-1 flex flex-wrap items-center gap-1.5">
						{badges}
					</div>
				</div>
				{actionSlot}
			</article>
		);
	}

	if (layout === "row") {
		const shared = toValidDate(sharedAt);
		// Narrow screens: badges get the full card width under the image and
		// title. From sm up they sit under the title, next to the image.
		return (
			<article
				className={cn(
					CARD_SURFACE,
					"grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2 p-2 sm:gap-x-4 sm:gap-y-1.5",
					className
				)}
				data-hold-menu=""
				data-layout="row"
			>
				<div className="relative aspect-video w-24 shrink-0 overflow-hidden rounded-lg bg-muted sm:row-span-2 sm:w-32 sm:self-center">
					{media ?? (
						<DefaultMedia
							entry={entry}
							imageComponent={imageComponent}
							sizes="128px"
						/>
					)}
				</div>
				<div className="min-w-0 sm:self-end">
					<Heading className="truncate font-semibold text-foreground text-sm">
						{title}
					</Heading>
					{entry.tagline && (
						<p className="mt-0.5 line-clamp-2 text-muted-foreground text-sm leading-snug">
							{entry.tagline}
						</p>
					)}
				</div>
				{actions ? (
					<div className={cn(ACTION_SLOT, "sm:row-span-2 sm:self-center")}>
						{actions}
					</div>
				) : (
					<span aria-hidden="true" className="sm:row-span-2" />
				)}
				<div className="col-span-3 flex min-w-0 flex-wrap items-center gap-1.5 sm:col-span-1 sm:col-start-2 sm:self-start">
					{badges}
					{publisher && (
						<PublisherLine
							className="ml-1"
							imageComponent={imageComponent}
							publisher={publisher}
						/>
					)}
					{shared && (
						<span className="text-muted-foreground text-xs">
							Shared <LocalTime format="shortMonthYear" value={shared} />
						</span>
					)}
				</div>
			</article>
		);
	}

	// Gallery card: the picture leads edge to edge, then a logo, the name
	// and one line. Kind and pricing live on the detail page, not the card.
	const pills = (entry.sponsored || entry.featured || extraBadges) && (
		<div className="pointer-events-none absolute top-3 left-3 z-[1] flex flex-wrap gap-1">
			{entry.sponsored && <MediaPill>Sponsored</MediaPill>}
			{entry.featured && <MediaPill tone="strong">Editor's pick</MediaPill>}
			{extraBadges}
		</div>
	);
	return (
		<article
			className={cn("group/card relative flex flex-col", className)}
			data-hold-menu=""
			data-layout="grid"
		>
			<div className={CARD_PICTURE}>
				{/* Link previews are 1.91:1, so the picture is that shape and fills the card edge to edge. */}
				<div className="size-full transition-transform duration-500 ease-out group-hover/card:scale-[1.03]">
					{media ?? (
						<DefaultMedia
							entry={entry}
							imageComponent={imageComponent}
							sizes="(min-width: 1280px) 25vw, (min-width: 640px) 45vw, 90vw"
						/>
					)}
				</div>
				{pills}
				<span
					aria-hidden="true"
					className="pointer-events-none absolute top-3 right-3 z-[1] flex size-8 items-center justify-center rounded-full bg-background/90 text-foreground opacity-0 shadow-sm backdrop-blur transition-opacity duration-300 group-hover/card:opacity-100"
				>
					<ArrowUpRight className="size-4" />
				</span>
			</div>
			<div className="px-0.5 pt-3">
				<div className="flex items-center gap-3">
					<EntryLogoTile
						entryLogo={entryLogoSrc({
							entryLogo: entry.logo,
							githubOwner: entry.github?.repo.owner,
						})}
						imageSrc={entry.ogImage}
						logo={publisher?.logo}
						name={entry.name}
					/>
					<Heading className="min-w-0 flex-1 truncate font-medium text-[14.5px] text-foreground leading-5 tracking-[-0.01em]">
						{title}
					</Heading>
					{actionSlot}
				</div>
				{/* What it does, in two full lines under the name rather than a few
				    cut-off words beside it. Two lines tall on every card, so the
				    lines under the cards stay level across a row. */}
				<p
					className="mt-1 line-clamp-2 min-h-10 text-pretty pl-12 text-[13px] text-muted-foreground leading-5"
					data-card-tagline=""
				>
					{entry.tagline || publisher?.name || " "}
				</p>
			</div>
		</article>
	);
}
