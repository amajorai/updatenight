"use client";

import {
	DropDrawer,
	DropDrawerContent,
	DropDrawerTrigger,
} from "@updatenight/ui/components/drop-drawer";
import { EntryBadge } from "@updatenight/ui/components/entry-badge";
import {
	EntryCard,
	type EntryCardImageProps,
	type EntryCardLayout,
	type EntryCardLinkProps,
	EntryCardPlaceholder,
} from "@updatenight/ui/components/entry-card";
import {
	formatStars,
	RepoTile,
	StarIcon,
} from "@updatenight/ui/components/entry-card-media";
import { cn } from "@updatenight/ui/lib/utils";
import { MoreHorizontal } from "lucide-react";
import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import type * as React from "react";
import { useState } from "react";
import {
	type CardFeedback,
	CardFeedbackItems,
	feedbackMotion,
	useCardFeedback,
} from "@/src/components/card-feedback/card-feedback";
import { EntryCardFrame } from "@/src/components/card-feedback/entry-card-frame";
import { CardStackMenuItems } from "@/src/components/card-stack-menu-items";
import {
	LibraryShots,
	usableLibraryShots,
} from "@/src/components/library-shots";
import { MakerLink } from "@/src/components/maker-link";
import { curatedOrigin, OriginMark } from "@/src/components/origin-mark";
import { SavePopover } from "@/src/components/save-popover";
import { TimeAgo } from "@/src/components/time-ago";
import {
	type DiscoveryEntry,
	entryHref,
	isComponentPage,
} from "@/src/lib/catalog-entry";
import { githubCardRepo } from "@/src/lib/entry-pictures";
import { storyCountLabel } from "@/src/lib/publisher-counts";
import type { CardFeedbackSurface } from "@/src/lib/self-library";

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
	priority = false,
	sizes,
}: {
	entry: DiscoveryEntry;
	fit?: "cover" | "contain";
	priority?: boolean;
	sizes: string;
}) {
	const [failed, setFailed] = useState(false);
	const src = entry.ogImage ?? entry.screenshots?.[0];
	if (!src || failed) {
		return <EntryCardPlaceholder name={entry.name} />;
	}
	// GitHub's preview card (or our stored copy of it) is a wall of tiny
	// numbers: the repo tile replaces it, and the stars go on the card's line.
	const repo = githubCardRepo(src, entry.github);
	if (repo) {
		return <RepoTile name={entry.name} repo={repo} />;
	}
	const picture = {
		alt: "",
		fetchPriority: priority ? ("high" as const) : undefined,
		height: 180,
		onError: () => setFailed(true),
		priority,
		sizes,
		src,
		width: 320,
	};
	if (fit === "contain") {
		// A logo. On the dark page it stands on a white tile of its own: many
		// logos are black on a clear background.
		return (
			<span className="flex size-full items-center justify-center p-6">
				<Image
					{...picture}
					className="h-full w-auto max-w-full object-contain dark:rounded-2xl dark:bg-white dark:p-2"
				/>
			</span>
		);
	}
	return <Image {...picture} className="size-full object-cover object-top" />;
}

/**
 * Secondary card actions. Holds the stack toggle so it stays off the card
 * face and, where the card takes them, "Not interested" and "More like this".
 */
function CardMenu({
	entry,
	feedback,
}: {
	entry: DiscoveryEntry;
	feedback?: CardFeedback;
}) {
	return (
		<DropDrawer>
			<DropDrawerTrigger
				aria-label={`More actions for ${entry.name}`}
				className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground outline-none transition-colors hover:bg-foreground/10 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-expanded:bg-foreground/10"
				data-feedback-trigger={feedback?.triggerKey}
			>
				<MoreHorizontal aria-hidden="true" className="size-4" />
			</DropDrawerTrigger>
			<DropDrawerContent align="end" className={feedback ? "w-60" : "w-48"}>
				<CardStackMenuItems entry={entry} />
				{feedback && <CardFeedbackItems feedback={feedback} />}
			</DropDrawerContent>
		</DropDrawer>
	);
}

const GRID_SIZES = "(min-width: 1280px) 20vw, (min-width: 640px) 33vw, 90vw";

/**
 * The badges of a publisher card: verified, then its story count. Undefined
 * when there are none, so the card adds no empty badge row.
 */
function publisherBadges(entry: DiscoveryEntry): React.ReactNode {
	if (!(entry.verified || entry.newsCount)) {
		return;
	}
	return (
		<>
			{entry.verified && <EntryBadge variant="verified" />}
			{entry.newsCount ? (
				<span className="inline-flex h-5 shrink-0 items-center whitespace-nowrap rounded-full bg-muted px-2 font-medium text-muted-foreground text-xs tabular-nums leading-none">
					{storyCountLabel(entry.newsCount)}
				</span>
			) : null}
		</>
	);
}

/**
 * The catalog card used by every listing in the web app: the shared
 * `EntryCard` with client navigation, resized images, Save and a menu.
 */
export function CatalogEntryCard({
	badges,
	className,
	entry,
	feedback,
	headingLevel,
	layout = "grid",
	priority = false,
	showChanged = false,
}: {
	/** Extra badges after the kind and pricing badges. */
	badges?: React.ReactNode;
	className?: string;
	entry: DiscoveryEntry;
	/**
	 * Where the card is, when it takes "Not interested" and "More like this"
	 * in its menu (the directory and For you). Left out, it has neither: a
	 * card in the reader's own saved list is not something to hide.
	 */
	feedback?: CardFeedbackSurface;
	headingLevel?: "h2" | "h3" | "h4";
	layout?: EntryCardLayout;
	/** The first picture of the page: it loads at once, before the others. */
	priority?: boolean;
	/**
	 * Say when the entry last changed on the line under a gallery card. For a
	 * list in the order of the last change, where the date explains the order.
	 */
	showChanged?: boolean;
}) {
	const href = entryHref(entry);
	const sizes = layout === "grid" ? GRID_SIZES : "128px";

	if (entry.variant === "publisher") {
		return (
			<EntryCard
				badges={publisherBadges(entry)}
				className={className}
				entry={{ ...entry, featured: false, sponsored: false }}
				headingLevel={headingLevel}
				href={href}
				kindLabel="Publisher"
				layout={layout}
				linkComponent={CardLink}
				media={
					<EntryMedia
						entry={entry}
						fit="contain"
						priority={priority}
						sizes={sizes}
					/>
				}
				showPricing={false}
			/>
		);
	}

	const props = {
		badges,
		className,
		entry,
		headingLevel,
		href,
		layout,
		priority,
		showChanged,
		sizes,
	};
	return feedback ? (
		<ToolCardWithFeedback {...props} surface={feedback} />
	) : (
		<ToolCard {...props} />
	);
}

interface ToolCardProps {
	badges?: React.ReactNode;
	className?: string;
	entry: DiscoveryEntry;
	feedback?: CardFeedback;
	headingLevel?: "h2" | "h3" | "h4";
	href: string;
	layout: EntryCardLayout;
	priority: boolean;
	showChanged: boolean;
	sizes: string;
}

/**
 * A tool card that takes the two card actions: it folds away on "Not
 * interested" (and stays away), and says "More like this" under itself.
 */
function ToolCardWithFeedback({
	surface,
	...props
}: Omit<ToolCardProps, "feedback"> & { surface: CardFeedbackSurface }) {
	const { entry } = props;
	const feedback = useCardFeedback(
		{
			categories: entry.categories,
			id: entry._id,
			kind: entry.kind,
			name: entry.name,
			type: "entry",
		},
		surface
	);
	if (feedback.gone) {
		return null;
	}
	return (
		<ToolCard
			{...props}
			className={cn(props.className, feedbackMotion(feedback))}
			feedback={feedback}
		/>
	);
}

/** The picture of a tool, skill, MCP server or component card. */
function toolMedia(
	entry: DiscoveryEntry,
	layout: EntryCardLayout,
	sizes: string,
	priority: boolean
): React.ReactNode {
	if (layout === "compact") {
		return;
	}
	// A library with photos of its own components shows those, not its share image.
	const shots = usableLibraryShots(entry.libraryShots);
	if (shots.length > 0) {
		return (
			<LibraryShots shots={layout === "grid" ? shots : shots.slice(0, 1)} />
		);
	}
	if (isComponentPage(entry)) {
		return (
			<ComponentPreview
				autoPlay={false}
				className="size-full"
				compact
				fallbackImage={entry.ogImage ?? entry.screenshots?.[0]}
				name={entry.name}
				preview={entry.componentPreview}
			/>
		);
	}
	return <EntryMedia entry={entry} priority={priority} sizes={sizes} />;
}

/**
 * A catalog entry's card with its maker. The gallery card shows its badges
 * over the picture, where nothing can be clicked, so the maker goes on a
 * line under the card, outside its article, where the stretched title link
 * never covers it. The row and compact cards list the maker with their
 * badges, where the plain publisher line was.
 */
function ToolCard({
	badges,
	className,
	entry,
	feedback,
	headingLevel,
	href,
	layout,
	priority,
	showChanged,
	sizes,
}: ToolCardProps) {
	const maker = entry.brand ?? null;
	const stars = entry.github?.stars;
	const hasStars = stars !== undefined;
	const changedAt = showChanged ? entry.changedAt : undefined;
	// Only the curated tag shows; items the automation found carry none.
	const origin = curatedOrigin(entry.origin);
	const underCard =
		(maker !== null ||
			hasStars ||
			changedAt !== undefined ||
			origin !== undefined) &&
		layout === "grid";
	// What the line under the card says, in order, with a dot between each.
	const facts = [
		// The card above already shows the maker's logo, next to the name.
		maker && (
			<MakerLink
				className="min-w-0"
				key="maker"
				maker={maker}
				showLogo={false}
			/>
		),
		stars !== undefined && <StarCount key="stars" stars={stars} />,
		changedAt !== undefined && <ChangedAgo key="changed" value={changedAt} />,
		origin && (
			<OriginMark
				className="text-muted-foreground text-xs"
				key="origin"
				origin={origin}
			/>
		),
	].filter(Boolean);
	const card = (
		<EntryCard
			actions={
				<>
					<SavePopover entryId={entry._id} name={entry.name} />
					<CardMenu entry={entry} feedback={feedback} />
				</>
			}
			badges={
				(maker || hasStars || origin) && !underCard ? (
					<>
						{badges}
						{maker && <MakerLink className="ml-1" maker={maker} />}
						{stars !== undefined && (
							<StarCount className="ml-1" stars={stars} />
						)}
						{origin && (
							<OriginMark
								className="ml-1 text-muted-foreground text-xs"
								origin={origin}
							/>
						)}
					</>
				) : (
					badges
				)
			}
			className={underCard ? undefined : className}
			// The maker line names the maker, so an empty tagline does not fall
			// back to the maker's name a second time.
			entry={underCard ? { ...entry, tagline: entry.tagline || " " } : entry}
			headingLevel={headingLevel}
			href={href}
			imageComponent={CardImage}
			layout={layout}
			linkComponent={CardLink}
			media={toolMedia(entry, layout, sizes, priority)}
			publisher={
				maker && underCard ? { logo: maker.logo, name: maker.name } : null
			}
			sharedAt={entry.sharedAt}
		/>
	);
	return (
		<EntryCardFrame
			card={card}
			className={className}
			facts={
				underCard
					? facts.flatMap((fact, index) =>
							index === 0
								? [fact]
								: [<FactDot key={`dot-${String(index)}`} />, fact]
						)
					: null
			}
			feedback={feedback}
		/>
	);
}

/** The dot between two facts of the line under a card. */
export function FactDot() {
	return (
		<span aria-hidden="true" className="text-muted-foreground/50 text-xs">
			·
		</span>
	);
}

/** "Updated 3d ago", with the full date on hover or tap. */
export function ChangedAgo({ value }: { value: string }) {
	return (
		<span className="inline-flex shrink-0 items-center gap-1 text-muted-foreground text-xs">
			Updated
			<TimeAgo value={value} />
		</span>
	);
}

/** A GitHub star count: the amber star and a short number, the full one on hover. */
function StarCount({
	className,
	stars,
}: {
	className?: string;
	stars: number;
}) {
	const full = stars.toLocaleString("en-US");
	return (
		<span
			className={cn(
				"inline-flex shrink-0 items-center gap-1 text-muted-foreground text-xs tabular-nums",
				className
			)}
			title={`${full} stars on GitHub`}
		>
			<StarIcon className="size-3" />
			{formatStars(stars)}
			<span className="sr-only"> stars on GitHub</span>
		</span>
	);
}
