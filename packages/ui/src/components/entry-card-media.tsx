import type * as React from "react";
import { entryLogoSrc, githubAvatarUrl } from "../lib/entry-logo";
import { cn } from "../lib/utils";
import { EntryLogoImage } from "./entry-logo-image";

/**
 * Gallery media for catalog cards. GitHub's generated link previews are walls
 * of tiny text, so entries that only have one get a picture tile instead: the
 * name in big type on a soft wash of the owner's colours.
 */

const GITHUB_OG_HOST = "opengraph.githubassets.com";

export interface GithubRepoRef {
	owner: string;
	repo: string;
}

/** Owner and repo from a GitHub link preview URL, or null for other images. */
export function githubRepoFromImage(
	src: string | undefined | null
): GithubRepoRef | null {
	if (!src) {
		return null;
	}
	try {
		const url = new URL(src);
		if (url.hostname !== GITHUB_OG_HOST) {
			return null;
		}
		// Path: /<hash>/<owner>/<repo>
		const [, owner, repo] = url.pathname.split("/").filter(Boolean);
		return owner && repo ? { owner, repo } : null;
	} catch {
		return null;
	}
}

const GITHUB_CARD_COPY_RE = /\/covers\/[a-z-]+\/[^/]+-card\.png$/i;

/**
 * True for our stored copy of a GitHub preview card (the covers job saves it
 * as `covers/<kind>/<slug>-card.png`): the same wall of tiny numbers.
 */
export function isGithubCardCopy(src: string | undefined | null): boolean {
	if (!src) {
		return false;
	}
	try {
		return GITHUB_CARD_COPY_RE.test(new URL(src).pathname);
	} catch {
		return false;
	}
}

const COMPACT_STARS = new Intl.NumberFormat("en-US", {
	maximumFractionDigits: 1,
	notation: "compact",
});

/** A star count as a card shows it: 950, 8.2K, 112K, 1.4M. */
export function formatStars(stars: number): string {
	return COMPACT_STARS.format(stars);
}

/** The filled star GitHub uses, in its own amber. */
export function StarIcon({ className }: { className?: string }) {
	return (
		<svg
			aria-hidden="true"
			className={cn("shrink-0 fill-amber-400", className)}
			viewBox="0 0 16 16"
		>
			<path d="M8 .25a.75.75 0 0 1 .673.418l1.882 3.815 4.21.612a.75.75 0 0 1 .416 1.279l-3.046 2.97.719 4.192a.751.751 0 0 1-1.088.791L8 12.347l-3.766 1.98a.75.75 0 0 1-1.088-.79l.72-4.194L.818 6.374a.75.75 0 0 1 .416-1.28l4.21-.611L7.327.668A.75.75 0 0 1 8 .25Z" />
		</svg>
	);
}

export { githubAvatarUrl } from "../lib/entry-logo";

/**
 * Picture tile for a GitHub-only entry: the name in big type on a soft wash of
 * the owner's colours. The avatar itself is not drawn here, because the card
 * already shows it next to the name and on the maker line.
 */
export function RepoTile({
	repo,
	name,
	className,
	stars,
}: {
	repo: GithubRepoRef;
	name: string;
	className?: string;
	/** Stars on GitHub, shown under the repository name when known. */
	stars?: number;
}) {
	const avatar = githubAvatarUrl(repo.owner);
	return (
		<div
			aria-hidden="true"
			className={cn(
				"relative flex size-full flex-col items-center justify-center gap-2 overflow-hidden bg-frame px-6 text-center",
				className
			)}
		>
			{/* Only the colours of the avatar, blurred into a wash. */}
			{/* biome-ignore lint/correctness/useImageSize: fills the tile */}
			<img
				alt=""
				className="absolute inset-0 size-full scale-150 object-cover opacity-30 blur-3xl saturate-150 dark:opacity-25"
				loading="lazy"
				src={avatar}
			/>
			<span className="relative line-clamp-2 max-w-full text-balance break-words font-display text-[28px] text-frame-ink leading-[1.05] tracking-[-0.015em] transition-transform duration-500 ease-out group-hover/card:scale-[1.02] sm:text-3xl">
				{name}
			</span>
			<span className="relative flex max-w-full items-center gap-2 font-medium text-[12px] text-frame-ink/60">
				<span className="truncate">
					{repo.owner}/{repo.repo}
				</span>
				{stars !== undefined && (
					<span className="inline-flex shrink-0 items-center gap-1 tabular-nums">
						<StarIcon className="size-3" />
						{formatStars(stars)}
					</span>
				)}
			</span>
		</div>
	);
}

/**
 * Small square logo next to the card title: the publisher's logo, else the
 * entry's own logo, else the GitHub owner's avatar, else the letter.
 */
export function EntryLogoTile({
	entryLogo,
	logo,
	name,
	imageSrc,
	className,
}: {
	/** The entry's own logo, after the publisher's. */
	entryLogo?: string;
	/** The publisher's logo. */
	logo?: string;
	name: string;
	imageSrc?: string;
	className?: string;
}) {
	const src = entryLogoSrc({
		brandLogo: logo,
		entryLogo,
		githubOwner: githubRepoFromImage(imageSrc)?.owner,
	});
	const base = cn(
		"size-9 shrink-0 overflow-hidden rounded-[10px] bg-frame text-sm ring-1 ring-black/[0.06] dark:ring-white/[0.08]",
		className
	);
	const letter = (
		<span
			aria-hidden="true"
			className={cn(
				base,
				"flex items-center justify-center font-medium text-foreground/60"
			)}
		>
			{name.trim().charAt(0).toUpperCase() || "?"}
		</span>
	);
	if (src) {
		// A dead logo URL shows the letter tile, not a broken image. On the dark
		// page the tile is white: many logos are black on a clear background.
		return (
			<EntryLogoImage
				className={cn(base, "object-cover dark:bg-white")}
				fallback={letter}
				src={src}
			/>
		);
	}
	return letter;
}

/** Small pill on the picture, for Featured and Sponsored. */
export function MediaPill({
	children,
	tone = "plain",
}: {
	children: React.ReactNode;
	tone?: "plain" | "strong";
}) {
	return (
		<span
			className={cn(
				"inline-flex h-6 items-center rounded-full px-2.5 font-medium text-[11.5px] shadow-sm",
				tone === "strong"
					? "bg-foreground text-background"
					: "bg-background/90 text-foreground backdrop-blur"
			)}
		>
			{children}
		</span>
	);
}
