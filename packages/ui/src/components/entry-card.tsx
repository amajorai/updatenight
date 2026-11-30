import type { CatalogEntryKind, PricingTier } from "@updatenight/types";
import {
	getComponentLibraryHref,
	getComponentPageHref,
} from "@updatenight/types/component-library";
import type * as React from "react";
import { cn } from "../lib/utils";
import { EntryBadge } from "./entry-badge";

export type EntryCardLayout = "grid" | "row" | "compact";

export interface EntryCardEntry {
	_id: string;
	categories?: string[];
	componentLibrarySlug?: string;
	componentSlug?: string;
	featured?: boolean;
	kind: CatalogEntryKind;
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

const SHARED_FORMAT = new Intl.DateTimeFormat("en-US", {
	month: "short",
	year: "numeric",
	timeZone: "UTC",
});

/** "Shared Nov 2026", or null when the date is missing or invalid. */
export function formatSharedAt(value: string | Date | null | undefined) {
	if (!value) {
		return null;
	}
	const date = value instanceof Date ? value : new Date(value);
	if (Number.isNaN(date.getTime())) {
		return null;
	}
	return `Shared ${SHARED_FORMAT.format(date)}`;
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

/** Name tile shown when an entry has no image or its image fails. */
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
				"flex size-full items-center justify-center bg-muted px-4 text-center font-semibold text-muted-foreground text-xl leading-tight",
				className
			)}
		>
			<span className="line-clamp-2">{name}</span>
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
	return (
		<ImageComponent
			alt=""
			className="size-full object-cover"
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
		const shared = formatSharedAt(sharedAt);
		// Narrow screens: badges get the full card width under the image and
		// title. From sm up they sit under the title, next to the image.
		return (
			<article
				className={cn(
					CARD_SURFACE,
					"grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2 p-2 sm:gap-x-4 sm:gap-y-1.5",
					className
				)}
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
						<span className="text-muted-foreground text-xs">{shared}</span>
					)}
				</div>
			</article>
		);
	}

	return (
		<article
			className={cn(CARD_SURFACE, "flex flex-col", className)}
			data-layout="grid"
		>
			<div className="relative m-1.5 mb-0 aspect-video overflow-hidden rounded-lg bg-muted">
				{media ?? (
					<DefaultMedia
						entry={entry}
						imageComponent={imageComponent}
						sizes="(min-width: 1280px) 20vw, (min-width: 640px) 33vw, 90vw"
					/>
				)}
			</div>
			<div className="flex flex-1 flex-col gap-2 p-3 pt-2.5">
				<div className="flex items-start gap-2">
					<div className="min-w-0 flex-1 pt-1">
						<Heading className="truncate font-semibold text-base text-foreground leading-snug">
							{title}
						</Heading>
						{publisher && (
							<PublisherLine
								className="mt-0.5"
								imageComponent={imageComponent}
								publisher={publisher}
							/>
						)}
					</div>
					{actionSlot}
				</div>
				{entry.tagline && (
					<p className="line-clamp-2 text-muted-foreground text-sm leading-relaxed">
						{entry.tagline}
					</p>
				)}
				<div className="mt-auto flex flex-wrap items-center gap-1.5 pt-1">
					{badges}
				</div>
			</div>
		</article>
	);
}
