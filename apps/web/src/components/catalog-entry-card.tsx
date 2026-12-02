"use client";

import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@updatenight/ui/components/dropdown-menu";
import { EntryBadge } from "@updatenight/ui/components/entry-badge";
import {
	EntryCard,
	type EntryCardImageProps,
	type EntryCardLayout,
	type EntryCardLinkProps,
	EntryCardPlaceholder,
} from "@updatenight/ui/components/entry-card";
import {
	githubRepoFromImage,
	RepoTile,
} from "@updatenight/ui/components/entry-card-media";
import { Check, ExternalLink, Layers, MoreHorizontal } from "lucide-react";
import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import type * as React from "react";
import { useState } from "react";
import { useCatalogCart } from "@/src/components/catalog-cart-provider";
import {
	LibraryShots,
	usableLibraryShots,
} from "@/src/components/library-shots";
import { SavePopover } from "@/src/components/save-popover";
import { MAX_CATALOG_CART_ITEMS } from "@/src/lib/catalog-cart";
import {
	cartItemForEntry,
	type DiscoveryEntry,
	entryHref,
	isComponentPage,
} from "@/src/lib/catalog-entry";

const ComponentPreview = dynamic(
	() =>
		import("@/src/components/component-preview").then(
			(module) => module.ComponentPreview
		),
	{ ssr: false }
);

/** next/image with the card's image props; hides itself if the file fails. */
function CardImage(props: EntryCardImageProps) {
	const [failed, setFailed] = useState(false);
	if (failed) {
		return null;
	}
	return <Image {...props} onError={() => setFailed(true)} />;
}

/**
 * The card's title link. It prefetches on hover, focus or touch instead of on
 * entering the viewport, so a page of cards does not fetch every entry route.
 */
function CardLink(props: EntryCardLinkProps) {
	const [active, setActive] = useState(false);
	const activate = () => {
		if (!active) {
			setActive(true);
		}
	};
	return (
		<Link
			{...props}
			onFocus={activate}
			onMouseEnter={activate}
			onTouchStart={activate}
			prefetch={active ? null : false}
		/>
	);
}

/** Card media: a resized next/image, or the name tile when there is none. */
function EntryMedia({
	entry,
	fit = "cover",
	sizes,
}: {
	entry: DiscoveryEntry;
	fit?: "cover" | "contain";
	sizes: string;
}) {
	const [failed, setFailed] = useState(false);
	const src = entry.ogImage ?? entry.screenshots?.[0];
	if (!src || failed) {
		return <EntryCardPlaceholder name={entry.name} />;
	}
	const repo = githubRepoFromImage(src);
	if (repo) {
		return <RepoTile name={entry.name} repo={repo} />;
	}
	return (
		<Image
			alt=""
			className={
				fit === "contain"
					? "size-full object-contain p-6"
					: "size-full object-cover object-top"
			}
			height={180}
			onError={() => setFailed(true)}
			sizes={sizes}
			src={src}
			width={320}
		/>
	);
}

/**
 * The menu items. They read the Stack only while the menu is open, so a page
 * of cards does not re-render every card when the Stack loads or changes.
 */
function CardMenuItems({ entry }: { entry: DiscoveryEntry }) {
	const { addItem, hydrated, items, removeItem } = useCatalogCart();
	const item = cartItemForEntry(entry);
	const inStack = items.some((cartItem) => cartItem.id === item.id);
	const full = items.length >= MAX_CATALOG_CART_ITEMS;
	let stackLabel = inStack ? "Remove from Stack" : "Add to Stack";
	if (!(inStack || hydrated)) {
		stackLabel = "Loading Stack";
	} else if (full && !inStack) {
		stackLabel = "Stack is full";
	}

	return (
		<>
			<DropdownMenuItem
				disabled={!hydrated || (full && !inStack)}
				onClick={() => (inStack ? removeItem(item.id) : addItem(item))}
			>
				{inStack ? <Check aria-hidden="true" /> : <Layers aria-hidden="true" />}
				{stackLabel}
			</DropdownMenuItem>
			<DropdownMenuItem
				render={
					<a href={item.href} rel="noopener" target="_blank">
						<ExternalLink aria-hidden="true" />
						Open in new tab
					</a>
				}
			/>
		</>
	);
}

/** Secondary card actions. Holds the Stack toggle so it stays off the card face. */
function CardMenu({ entry }: { entry: DiscoveryEntry }) {
	return (
		<DropdownMenu>
			<DropdownMenuTrigger
				aria-label={`More actions for ${entry.name}`}
				className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground outline-none transition-colors hover:bg-foreground/10 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-expanded:bg-foreground/10"
			>
				<MoreHorizontal aria-hidden="true" className="size-4" />
			</DropdownMenuTrigger>
			<DropdownMenuContent align="end" className="w-48">
				<CardMenuItems entry={entry} />
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

const GRID_SIZES = "(min-width: 1280px) 20vw, (min-width: 640px) 33vw, 90vw";

/**
 * The catalog card used by every listing in the web app: the shared
 * `EntryCard` with client navigation, resized images, Save and a menu.
 */
export function CatalogEntryCard({
	badges,
	className,
	entry,
	headingLevel,
	layout = "grid",
}: {
	/** Extra badges after the kind and pricing badges. */
	badges?: React.ReactNode;
	className?: string;
	entry: DiscoveryEntry;
	headingLevel?: "h2" | "h3" | "h4";
	layout?: EntryCardLayout;
}) {
	const href = entryHref(entry);
	const sizes = layout === "grid" ? GRID_SIZES : "128px";

	if (entry.variant === "publisher") {
		return (
			<EntryCard
				badges={entry.verified ? <EntryBadge variant="verified" /> : undefined}
				className={className}
				entry={{ ...entry, featured: false, sponsored: false }}
				headingLevel={headingLevel}
				href={href}
				kindLabel="Publisher"
				layout={layout}
				linkComponent={CardLink}
				media={<EntryMedia entry={entry} fit="contain" sizes={sizes} />}
				showPricing={false}
			/>
		);
	}

	// A library with photos of its own components shows those, not its share image.
	const shots = usableLibraryShots(entry.libraryShots);
	let media: React.ReactNode;
	if (shots.length > 0) {
		media = (
			<LibraryShots shots={layout === "grid" ? shots : shots.slice(0, 1)} />
		);
	} else if (isComponentPage(entry)) {
		media = (
			<ComponentPreview
				autoPlay={false}
				className="size-full"
				compact
				fallbackImage={entry.ogImage ?? entry.screenshots?.[0]}
				name={entry.name}
				preview={entry.componentPreview}
			/>
		);
	} else {
		media = <EntryMedia entry={entry} sizes={sizes} />;
	}

	return (
		<EntryCard
			actions={
				<>
					<SavePopover entryId={entry._id} />
					<CardMenu entry={entry} />
				</>
			}
			badges={badges}
			className={className}
			entry={entry}
			headingLevel={headingLevel}
			href={href}
			imageComponent={CardImage}
			layout={layout}
			linkComponent={CardLink}
			media={layout === "compact" ? undefined : media}
			publisher={
				entry.brand
					? {
							logo: entry.brand.logo,
							name: entry.brand.name,
							slug: entry.brand.slug,
							verified: entry.brand.verified,
						}
					: null
			}
			sharedAt={entry.sharedAt}
		/>
	);
}
