"use client";

import { CARD_PICTURE } from "@updatenight/ui/components/entry-card";
import {
	type GithubRepoRef,
	RepoTile,
} from "@updatenight/ui/components/entry-card-media";
import { entryLogoSrc } from "@updatenight/ui/lib/entry-logo";
import { cn } from "@updatenight/ui/lib/utils";
import Link from "next/link";
import { useMemo, useState } from "react";
import {
	CardFeedbackMenu,
	feedbackMotion,
	MoreLikeThisNote,
	useCardFeedback,
} from "@/src/components/card-feedback/card-feedback";
import { HoverPreview } from "@/src/components/hover-cards/hover-preview";
import { PickLogo } from "@/src/components/onboarding/pick-tile";
import { OriginMark } from "@/src/components/origin-mark";
import { SavePopover } from "@/src/components/save-popover";
import { type DiscoveryEntry, entryHref } from "@/src/lib/catalog-entry";
import { entryMedia } from "@/src/lib/entry-media";
import { entryPictures, githubCardRepo } from "@/src/lib/entry-pictures";
import { useCardSignals } from "@/src/lib/for-you-signals";
import { MEDIA_MAX } from "@/src/lib/media";
import type { CardFeedbackSurface } from "@/src/lib/self-library";
import {
	type EntryShareKind,
	entryShareSubject,
} from "@/src/lib/share/subjects";
import { AttachmentCarousel } from "./attachment-carousel/attachment-carousel";
import type { CarouselPhoto } from "./attachment-carousel/carousel-geometry";
import { FEED_ROW_MENU } from "./feed-news-card";
import { FEED_ROW, FEED_ROW_HEAD } from "./feed-row-classes";
import { ItemActions } from "./item-actions";

/** What a catalog entry is, in a word, on its feed row. */
const KIND_WORD: Record<DiscoveryEntry["kind"], string> = {
	component: "Component",
	"component-library": "Components",
	mcp: "MCP server",
	skill: "Skill",
	tool: "Tool",
};

/** The entry kinds with a share card of their own; a single component has none. */
const SHARE_KINDS: Partial<Record<DiscoveryEntry["kind"], EntryShareKind>> = {
	"component-library": "library",
	mcp: "mcp",
	skill: "skill",
	tool: "tool",
};

/**
 * The logo of an entry: its maker's, else its own, else the owner of its
 * repository.
 */
export function entryLogoUrl(entry: DiscoveryEntry): string | undefined {
	return entryLogoSrc(
		{
			brandLogo: entry.brand?.logo,
			entryLogo: entry.logo,
			githubOwner: entry.github?.repo.owner,
		},
		96
	);
}

/**
 * An entry's picture comes from its maker's own site, so it is fetched and
 * resized by the image optimizer, as on the directory's cards: twice the
 * feed column, for a sharp screen.
 */
function feedPictureUrl(src: string): string {
	return `/_next/image?url=${encodeURIComponent(src)}&w=1200&q=75`;
}

/**
 * The pictures and videos of an entry's row, as the stack reads them, or the
 * repository to draw the repo tile of when GitHub's own card is all it has.
 */
function entryPhotos(entry: DiscoveryEntry): {
	photos: CarouselPhoto[];
	repo?: GithubRepoRef;
} {
	const media = entry.media?.length ? entryMedia(entry) : [];
	if (media.length > 0) {
		return {
			photos: media
				.slice(0, MEDIA_MAX)
				.map((piece) =>
					piece.kind === "image"
						? { ...piece, url: feedPictureUrl(piece.url) }
						: piece
				),
		};
	}
	const pictures = entryPictures(entry);
	// No size comes with the pictures: the stack reads their shape as they load.
	return {
		photos: pictures.map((src) => ({
			alt: `A picture of ${entry.name}`,
			height: 0,
			url: feedPictureUrl(src),
			width: 0,
		})),
		repo: pictures[0] ? githubCardRepo(pictures[0], entry.github) : undefined,
	};
}

/**
 * A catalog entry in the For you feed, as a row like a story: the logo where
 * a person's picture would be, the name and what it is, then its pictures
 * the width of the column (the same stack a story's pictures stand in, so
 * the same tallest height and the same space round it): its gallery when it
 * has 2 or more real pictures, else its one picture, else, with nothing but
 * GitHub's own card, the repo tile. An entry whose source was read for videos
 * too shows those first, playing. Then its tagline.
 * The whole row opens its page; a picture opens whole in the viewer; the
 * "..." takes "Not interested" and "More like this". Under it the heart is
 * Like, and the bookmark at the far right is Save.
 */
export function FeedEntryCard({
	authenticated,
	entry,
	reason,
	surface = "for-you",
}: {
	/**
	 * Whether the viewer is signed in. Given in the feed, where an entry takes
	 * likes and replies like a post; left out, the row has no actions.
	 */
	authenticated?: boolean;
	entry: DiscoveryEntry;
	/** Why For you shows it, e.g. "Because you love Cursor": in the row's menu. */
	reason?: string;
	surface?: CardFeedbackSurface;
}) {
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
	const signals = useCardSignals({ id: entry._id, type: "entry" });
	const [logoBroken, setLogoBroken] = useState(false);
	const { photos, repo } = useMemo(() => entryPhotos(entry), [entry]);
	const share = useMemo(() => {
		const kind = entry.href ? undefined : SHARE_KINDS[entry.kind];
		return kind ? entryShareSubject(kind, entry) : undefined;
	}, [entry]);
	if (feedback.gone) {
		return null;
	}
	const logo = logoBroken ? undefined : entryLogoUrl(entry);
	return (
		<article
			className={cn(
				FEED_ROW,
				"group/row transition-colors duration-200 hover:bg-frame/60",
				feedbackMotion(feedback)
			)}
			data-hold-menu=""
			onClickCapture={signals.onClickCapture}
			ref={signals.ref}
		>
			{logo ? (
				<PickLogo
					bleed
					candidate={{ logo }}
					className="size-10 rounded-[10px]"
					onBroken={() => setLogoBroken(true)}
				/>
			) : (
				<span
					aria-hidden="true"
					className="flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-frame font-medium text-foreground/60"
				>
					{entry.name.charAt(0).toUpperCase()}
				</span>
			)}
			<div className="min-w-0 flex-1">
				<div className={FEED_ROW_HEAD}>
					<h3 className="min-w-0 truncate font-semibold text-foreground">
						<Link
							className="outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-2 focus-visible:after:ring-ring"
							href={entryHref(entry)}
						>
							{entry.kind === "component" ? (
								entry.name
							) : (
								<HoverPreview
									target={{ kind: entry.kind, slug: entry.slug, type: "entry" }}
								>
									{entry.name}
								</HoverPreview>
							)}
						</Link>
					</h3>
					<span className="inline-flex h-5 shrink-0 items-center rounded-full bg-frame px-2 font-medium text-[11.5px] text-foreground/65 transition-colors duration-200 group-hover/row:bg-frame-hover">
						{KIND_WORD[entry.kind]}
					</span>
					<OriginMark origin={entry.origin} variant="pill" />
					<CardFeedbackMenu
						className={FEED_ROW_MENU}
						feedback={feedback}
						label={`More for ${entry.name}`}
						reason={reason}
						report={{
							noun: entry.kind === "tool" ? "tool" : "listing",
							targetId: entry._id,
							targetType: "entry",
						}}
					/>
				</div>
				{repo && (
					<div className={cn(CARD_PICTURE, "mt-3 mb-3")}>
						<RepoTile
							name={entry.name}
							repo={repo}
							stars={entry.github?.stars}
						/>
					</div>
				)}
				{!repo && photos.length > 0 && (
					// Over the row's link, so a tap on a picture opens the picture.
					<div className="relative z-[1] mt-3 mb-3">
						<AttachmentCarousel author={entry.name} photos={photos} />
					</div>
				)}
				<p className="mt-1.5 line-clamp-3 min-w-0 text-[14px] text-foreground/60 leading-[1.45] sm:line-clamp-2">
					{entry.tagline}
				</p>
				{authenticated !== undefined && (
					<ItemActions
						authenticated={authenticated}
						end={
							<SavePopover
								className="-mr-1.5 pointer-coarse:-mr-3.5 ml-auto"
								entryId={entry._id}
								name={entry.name}
								size="row"
							/>
						}
						href={entryHref(entry)}
						id={entry._id}
						share={share}
						type="entry"
					/>
				)}
				<MoreLikeThisNote className="mt-2.5" feedback={feedback} />
			</div>
		</article>
	);
}
