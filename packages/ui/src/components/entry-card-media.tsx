import type * as React from "react";
import { cn } from "../lib/utils";

/**
 * Gallery media for catalog cards. GitHub's generated link previews are walls
 * of tiny text, so entries that only have one get a picture tile instead: the
 * owner's avatar as an app-icon style tile on a soft wash of its own colours.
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

export function githubAvatarUrl(owner: string, size = 160): string {
	return `https://github.com/${encodeURIComponent(owner)}.png?size=${size}`;
}

/** Picture tile for a GitHub-only entry. Plain img: avatars are tiny. */
export function RepoTile({
	repo,
	name,
	className,
}: {
	repo: GithubRepoRef;
	name: string;
	className?: string;
}) {
	const avatar = githubAvatarUrl(repo.owner);
	return (
		<div
			aria-hidden="true"
			className={cn(
				"relative flex size-full flex-col items-center justify-center gap-3 overflow-hidden bg-frame",
				className
			)}
		>
			{/* biome-ignore lint/correctness/useImageSize: fills the tile */}
			<img
				alt=""
				className="absolute inset-0 size-full scale-150 object-cover opacity-30 blur-3xl saturate-150 dark:opacity-25"
				loading="lazy"
				src={avatar}
			/>
			<img
				alt=""
				className="relative size-16 rounded-[22%] bg-background object-cover shadow-[0_1px_2px_rgb(0_0_0/0.08),0_12px_28px_-10px_rgb(0_0_0/0.35)] ring-1 ring-black/5 transition-transform duration-500 ease-out group-hover/card:scale-105 sm:size-[72px]"
				height={72}
				loading="lazy"
				src={avatar}
				width={72}
			/>
			<span className="relative max-w-[85%] truncate font-medium text-[13px] text-frame-ink/70">
				{repo.owner}/<span className="text-frame-ink">{repo.repo}</span>
			</span>
			<span className="sr-only">{name}</span>
		</div>
	);
}

/** Small square logo next to the card title: publisher logo, avatar or letter. */
export function EntryLogoTile({
	logo,
	name,
	imageSrc,
	className,
}: {
	logo?: string;
	name: string;
	imageSrc?: string;
	className?: string;
}) {
	const repo = githubRepoFromImage(imageSrc);
	const src = logo ?? (repo ? githubAvatarUrl(repo.owner, 64) : undefined);
	const base = cn(
		"size-9 shrink-0 overflow-hidden rounded-[10px] bg-frame ring-1 ring-black/[0.06] dark:ring-white/[0.08]",
		className
	);
	if (src) {
		return (
			<img
				alt=""
				aria-hidden="true"
				className={cn(base, "object-cover")}
				height={36}
				loading="lazy"
				src={src}
				width={36}
			/>
		);
	}
	return (
		<span
			aria-hidden="true"
			className={cn(
				base,
				"flex items-center justify-center font-medium text-foreground/60 text-sm"
			)}
		>
			{name.trim().charAt(0).toUpperCase() || "?"}
		</span>
	);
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
