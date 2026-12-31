"use client";

import { githubAvatarUrl } from "@updatenight/ui/components/entry-card-media";
import { EntryLogoImage } from "@updatenight/ui/components/entry-logo-image";
import { UserAvatar } from "@updatenight/ui/components/user-avatar";
import { VerifiedMark } from "@updatenight/ui/components/verified-badge";
import { cn } from "@updatenight/ui/lib/utils";
import { ArrowUpRight, Link2, MapPin, Newspaper, Star } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import { FollowToggle } from "@/src/components/follows/follow-toggle";
import type { NewsStory } from "@/src/components/news/news-card";
import {
	outletName,
	outletPictureUrl,
} from "@/src/components/news/outlet-link";
import { TimeAgo } from "@/src/components/time-ago";
import { entryHref } from "@/src/lib/catalog-entry";
import { withRef } from "@/src/lib/news";
import { publisherHref } from "@/src/lib/publisher-counts";
import {
	type HoverTarget,
	hostOf,
	hoverPath,
	shortCount,
	useHoverData,
} from "./hover-data";

/** The round button at the top right of a card, as X has "Follow". */
const OPEN =
	"inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-foreground px-3.5 font-medium text-[13px] text-background outline-none transition-opacity hover:opacity-85 focus-visible:ring-2 focus-visible:ring-ring";

/** The same button in the quiet colour, beside Follow. */
const VIEW = cn(
	OPEN,
	"bg-frame text-foreground hover:bg-frame-hover hover:opacity-100"
);

/** A small soft label, such as a kind or a skill. */
const CHIP =
	"inline-flex h-6 items-center gap-1 rounded-full bg-frame px-2.5 text-[12px] text-foreground/70";

const KIND_WORD: Record<string, string> = {
	component: "Component",
	"component-library": "Components",
	mcp: "MCP server",
	skill: "Skill",
	tool: "Tool",
};

const PRICING_WORD: Record<string, string> = {
	free: "Free",
	freemium: "Free plan",
	"open-source": "Open source",
	paid: "Paid",
};

function Shell({ children }: { children: ReactNode }) {
	return <div className="p-4">{children}</div>;
}

/** Skullet comes with the first card that waits, not with every page. */
const HoverWaiting = dynamic(
	() => import("./hover-waiting").then((module) => module.HoverWaiting),
	{ ssr: false }
);

function Waiting() {
	return (
		<Shell>
			<div aria-busy="true" className="min-h-39">
				<HoverWaiting />
			</div>
		</Shell>
	);
}

function Failed() {
	return (
		<Shell>
			<p className="text-[13.5px] text-foreground/60">
				Couldn't load more about this right now.
			</p>
		</Shell>
	);
}

/** The wide picture on top of a card. The card does without it when the file fails. */
function TopPicture({ className, src }: { className?: string; src: string }) {
	const [failed, setFailed] = useState(false);
	if (failed) {
		return null;
	}
	return (
		// biome-ignore lint/performance/noImgElement: share and story pictures come from many hosts
		<img
			alt=""
			aria-hidden="true"
			className={cn("aspect-[1.91/1] w-full bg-frame object-cover", className)}
			height={168}
			loading="lazy"
			onError={() => setFailed(true)}
			src={src}
			width={320}
		/>
	);
}

/** A picture from another site, square or round. */
function Picture({
	className,
	fallback,
	src,
}: {
	className?: string;
	/** Shown when there is no picture, or its file does not load. */
	fallback: ReactNode;
	src?: string | null;
}) {
	return src ? (
		<EntryLogoImage
			className={cn("bg-white object-cover", className)}
			fallback={fallback}
			src={src}
		/>
	) : (
		fallback
	);
}

/** The thin line of facts under a card's words. */
function Facts({ children }: { children: ReactNode }) {
	return (
		<div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px] text-foreground/60">
			{children}
		</div>
	);
}

function Stat({ label, value }: { label: string; value: number }) {
	return (
		<span>
			<span className="font-semibold text-foreground tabular-nums">
				{shortCount(value)}
			</span>{" "}
			{label}
		</span>
	);
}

interface PersonAnswer {
	image?: string | null;
	posts: unknown[];
	profile: {
		bio?: string;
		displayName: string;
		handle: string;
		headline?: string;
		location?: string;
		openToWork?: boolean;
		skills?: string[];
		websiteUrl?: string;
	};
	projects: unknown[];
}

function PersonBody({ path }: { path: string }) {
	const state = useHoverData<PersonAnswer>(path);
	if (state.status === "loading") {
		return <Waiting />;
	}
	if (state.status === "failed") {
		return <Failed />;
	}
	const { image, profile, projects } = state.data;
	const site = hostOf(profile.websiteUrl);
	return (
		<Shell>
			<div className="flex items-start justify-between gap-3">
				<UserAvatar
					className="size-14 text-[20px]"
					image={image}
					name={profile.displayName}
				/>
				<div className="flex items-center gap-1.5">
					<FollowToggle
						kind="person"
						name={profile.displayName}
						targetKey={profile.handle}
					/>
					<Link className={VIEW} href={`/people/${profile.handle}`}>
						View profile
					</Link>
				</div>
			</div>
			<p className="mt-3 truncate font-semibold text-[16px] leading-tight">
				{profile.displayName}
			</p>
			<p className="truncate text-[14px] text-foreground/60">
				@{profile.handle}
			</p>
			{profile.headline && (
				<p className="mt-2 text-[14px] text-foreground/85 leading-snug">
					{profile.headline}
				</p>
			)}
			{profile.bio && (
				<p className="mt-1.5 line-clamp-3 text-[14px] text-foreground/65 leading-snug">
					{profile.bio}
				</p>
			)}
			<Facts>
				{profile.location && (
					<span className="inline-flex items-center gap-1">
						<MapPin aria-hidden="true" className="size-3.5" />
						{profile.location}
					</span>
				)}
				{site && (
					<span className="inline-flex items-center gap-1">
						<Link2 aria-hidden="true" className="size-3.5" />
						{site}
					</span>
				)}
				<Stat
					label={projects.length === 1 ? "project" : "projects"}
					value={projects.length}
				/>
				{profile.openToWork && <span className={CHIP}>Open to work</span>}
			</Facts>
			{(profile.skills?.length ?? 0) > 0 && (
				<div className="mt-2.5 flex flex-wrap gap-1.5">
					{profile.skills?.slice(0, 4).map((skill) => (
						<span className={CHIP} key={skill}>
							{skill}
						</span>
					))}
				</div>
			)}
		</Shell>
	);
}

interface PublisherAnswer {
	description?: string;
	entryCount?: number;
	logo?: string;
	name: string;
	newsCount?: number;
	slug: string;
	verified?: boolean;
	website?: string;
}

function PublisherBody({ path }: { path: string }) {
	const state = useHoverData<PublisherAnswer>(path);
	if (state.status === "loading") {
		return <Waiting />;
	}
	if (state.status === "failed") {
		return <Failed />;
	}
	const brand = state.data;
	const site = hostOf(brand.website);
	return (
		<Shell>
			<div className="flex items-start justify-between gap-3">
				<Picture
					className="size-14 rounded-[14px]"
					fallback={
						<span className="grid size-14 place-items-center rounded-[14px] bg-frame font-semibold text-[20px] text-foreground/60">
							{brand.name.charAt(0).toUpperCase()}
						</span>
					}
					src={brand.logo}
				/>
				<div className="flex items-center gap-1.5">
					<FollowToggle
						kind="publisher"
						name={brand.name}
						targetKey={brand.slug}
					/>
					<Link className={VIEW} href={publisherHref(brand.slug)}>
						View page
					</Link>
				</div>
			</div>
			<p className="mt-3 flex min-w-0 items-center gap-1 font-semibold text-[16px] leading-tight">
				<span className="truncate">{brand.name}</span>
				{brand.verified && <VerifiedMark />}
			</p>
			<p className="truncate text-[14px] text-foreground/60">@{brand.slug}</p>
			{brand.description && (
				<p className="mt-2 line-clamp-4 text-[14px] text-foreground/75 leading-snug">
					{brand.description}
				</p>
			)}
			<Facts>
				{site && (
					<span className="inline-flex items-center gap-1">
						<Link2 aria-hidden="true" className="size-3.5" />
						{site}
					</span>
				)}
				{(brand.entryCount ?? 0) > 0 && (
					<Stat
						label={brand.entryCount === 1 ? "tool" : "tools"}
						value={brand.entryCount ?? 0}
					/>
				)}
				{(brand.newsCount ?? 0) > 0 && (
					<Stat
						label={brand.newsCount === 1 ? "story" : "stories"}
						value={brand.newsCount ?? 0}
					/>
				)}
			</Facts>
		</Shell>
	);
}

interface EntryAnswer {
	brand?: { logo?: string | null; name?: string; slug?: string } | null;
	categories?: string[];
	componentLibrarySlug?: string;
	componentSlug?: string;
	description?: string;
	github?: { repo?: { owner?: string }; stars?: number } | null;
	kind: string;
	name: string;
	ogImage?: string;
	pricing?: string;
	slug: string;
	tagline?: string;
}

function EntryBody({ path }: { path: string }) {
	const state = useHoverData<EntryAnswer>(path);
	if (state.status === "loading") {
		return <Waiting />;
	}
	if (state.status === "failed") {
		return <Failed />;
	}
	const entry = state.data;
	const owner = entry.github?.repo?.owner;
	const logo =
		entry.brand?.logo || (owner ? githubAvatarUrl(owner, 112) : undefined);
	const pricing = entry.pricing ? PRICING_WORD[entry.pricing] : undefined;
	const stars = entry.github?.stars ?? 0;
	return (
		<>
			{entry.ogImage && (
				<TopPicture className="object-top" src={entry.ogImage} />
			)}
			<Shell>
				<div className="flex items-start justify-between gap-3">
					<Picture
						className="size-12 rounded-[12px]"
						fallback={
							<span className="grid size-12 place-items-center rounded-[12px] bg-frame font-semibold text-[18px] text-foreground/60">
								{entry.name.charAt(0).toUpperCase()}
							</span>
						}
						src={logo}
					/>
					<Link className={OPEN} href={entryHref(entry as never)}>
						Open
					</Link>
				</div>
				<p className="mt-3 truncate font-semibold text-[16px] leading-tight">
					{entry.name}
				</p>
				<p className="truncate text-[14px] text-foreground/60">
					{KIND_WORD[entry.kind] ?? "Tool"}
					{entry.brand?.name ? ` by ${entry.brand.name}` : ""}
				</p>
				{entry.tagline && (
					<p className="mt-2 text-[14px] text-foreground/85 leading-snug">
						{entry.tagline}
					</p>
				)}
				{entry.description && entry.description !== entry.tagline && (
					<p className="mt-1.5 line-clamp-3 text-[13.5px] text-foreground/60 leading-snug">
						{entry.description}
					</p>
				)}
				<div className="mt-3 flex flex-wrap gap-1.5">
					{stars > 0 && (
						<span className={CHIP}>
							<Star aria-hidden="true" className="size-3 fill-current" />
							{shortCount(stars)}
							<span className="sr-only"> GitHub stars</span>
						</span>
					)}
					{pricing && <span className={CHIP}>{pricing}</span>}
					{entry.categories?.slice(0, 3).map((category) => (
						<span className={CHIP} key={category}>
							{category}
						</span>
					))}
				</div>
			</Shell>
		</>
	);
}

function NewsBody({ path }: { path: string }) {
	const state = useHoverData<NewsStory>(path);
	if (state.status === "loading") {
		return <Waiting />;
	}
	if (state.status === "failed") {
		return <Failed />;
	}
	const story = state.data;
	const picture = story.image || story.media?.find((m) => m.kind === "image");
	const src = typeof picture === "string" ? picture : picture?.url;
	const host = hostOf(story.sourceUrl);
	const outletPicture = outletPictureUrl(story);
	return (
		<>
			{src && <TopPicture src={src} />}
			<Shell>
				<p className="flex min-w-0 items-center gap-2 text-[13px] text-foreground/60">
					<Picture
						className="size-5 rounded-[5px]"
						fallback={<Newspaper aria-hidden="true" className="size-4" />}
						src={outletPicture}
					/>
					<span className="truncate font-medium text-foreground/80">
						{outletName(story)}
					</span>
					<span aria-hidden="true">·</span>
					<TimeAgo className="shrink-0" value={story.postedAt} />
				</p>
				<p className="mt-2 font-semibold text-[15.5px] leading-snug">
					{story.title}
				</p>
				{story.summary && (
					<p className="mt-1.5 line-clamp-5 text-[13.5px] text-foreground/65 leading-snug">
						{story.summary}
					</p>
				)}
				<a
					className={cn(OPEN, "mt-3")}
					href={withRef(story.sourceUrl)}
					rel="noopener noreferrer"
					target="_blank"
				>
					Read on {host ?? "the site"}
					<ArrowUpRight aria-hidden="true" className="size-3.5" />
				</a>
			</Shell>
		</>
	);
}

/** The inside of a hover card: read when it opens, by what it is about. */
export function HoverBody({ target }: { target: HoverTarget }) {
	const path = hoverPath(target);
	switch (target.type) {
		case "person":
			return <PersonBody path={path} />;
		case "publisher":
			return <PublisherBody path={path} />;
		case "entry":
			return <EntryBody path={path} />;
		default:
			return <NewsBody path={path} />;
	}
}
