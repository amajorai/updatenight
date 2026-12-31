import type { BuildCoverStyle, ShowcaseProject } from "@updatenight/types";
import { CARD_PICTURE } from "@updatenight/ui/components/entry-card";
import {
	type GithubRepoRef,
	MediaPill,
	RepoTile,
} from "@updatenight/ui/components/entry-card-media";
import { EntryLogoImage } from "@updatenight/ui/components/entry-logo-image";
import { VerifiedMark } from "@updatenight/ui/components/verified-badge";
import { cn } from "@updatenight/ui/lib/utils";
import { Code2, Globe2 } from "lucide-react";
import Link from "next/link";
import { AVATAR, PICTURE } from "@/src/components/gallery/gallery-classes";
import { sourceIconUrl } from "@/src/lib/news";

/** A soft wash of the colours the builder picked, behind the picture. */
const coverWash: Record<BuildCoverStyle, string> = {
	blue: "from-sky-300 to-indigo-300",
	mint: "from-emerald-200 to-lime-200",
	orange: "from-orange-300 to-rose-200",
	violet: "from-violet-300 to-fuchsia-200",
};

const projectTypeLabels = {
	app: "App",
	tool: "Tool",
	website: "Website",
	"open-source": "Open source",
} as const;

/** Owner and repo of a github.com source link, or null for other links. */
function githubRepoFromUrl(url?: string): GithubRepoRef | null {
	if (!url) {
		return null;
	}
	try {
		const parsed = new URL(url);
		if (parsed.hostname !== "github.com") {
			return null;
		}
		const [owner, repo] = parsed.pathname.split("/").filter(Boolean);
		return owner && repo ? { owner, repo } : null;
	} catch {
		return null;
	}
}

/** The icon of the live site and the name in the display serif. */
function SiteTile({ project }: { project: ShowcaseProject }) {
	const icon = sourceIconUrl(project.demoUrl ?? "", 128);
	return (
		<div className="flex size-full flex-col items-center justify-center gap-3 bg-frame px-6 text-center">
			{icon && (
				<EntryLogoImage
					className="size-12 rounded-[22%] bg-background object-cover ring-1 ring-black/5"
					fallback={null}
					src={icon}
				/>
			)}
			<span className="line-clamp-2 max-w-full break-words font-display text-2xl text-frame-ink/80 leading-tight">
				{project.title}
			</span>
		</div>
	);
}

/** The GitHub owner tile when the source is on GitHub, otherwise the site icon and name. */
function ProjectTile({ project }: { project: ShowcaseProject }) {
	const repo = githubRepoFromUrl(project.sourceUrl);
	return repo ? (
		<RepoTile name={project.title} repo={repo} />
	) : (
		<SiteTile project={project} />
	);
}

/**
 * The large picture on a project's own page, in a soft frame. Builders do
 * not upload pictures yet, so the colours they picked only tint the frame.
 * Grid cards show the tile edge to edge instead (CARD_PICTURE).
 */
export function ProjectArtwork({
	className,
	project,
}: {
	className?: string;
	project: ShowcaseProject;
}) {
	return (
		<div
			aria-hidden="true"
			className={cn(
				"relative isolate flex aspect-[16/11] items-center overflow-hidden rounded-2xl bg-frame px-3.5 transition-colors duration-300 group-hover/card:bg-frame-hover sm:px-5",
				className
			)}
		>
			<div
				className={cn(
					"absolute inset-0 -z-10 bg-gradient-to-br opacity-25 blur-3xl dark:opacity-15",
					coverWash[project.coverStyle]
				)}
			/>
			<div
				className={cn(
					PICTURE,
					"mx-auto aspect-[40/21] max-w-3xl transition-transform duration-500 ease-out group-hover/card:-translate-y-1"
				)}
			>
				<ProjectTile project={project} />
			</div>
			<span className="pointer-events-none absolute top-3 left-3">
				<MediaPill>{projectTypeLabels[project.type]}</MediaPill>
			</span>
		</div>
	);
}

const ICON_LINK =
	"rounded-full p-1.5 text-foreground/60 transition-colors hover:bg-frame hover:text-foreground";

/**
 * A project in a grid: the picture edge to edge, then the text. The title is
 * an h3 under a section heading and an h2 where the page has none.
 */
export function ProjectCard({
	headingLevel: Heading = "h3",
	project,
}: {
	headingLevel?: "h2" | "h3";
	project: ShowcaseProject;
}) {
	return (
		<article className="group/card relative flex flex-col">
			<Link
				aria-label={`View ${project.title} project`}
				className="block rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
				href={`/projects/${project.id}`}
			>
				<div className={CARD_PICTURE}>
					<div className="size-full transition-transform duration-500 ease-out group-hover/card:scale-[1.03]">
						<ProjectTile project={project} />
					</div>
					<span className="pointer-events-none absolute top-3 left-3">
						<MediaPill>{projectTypeLabels[project.type]}</MediaPill>
					</span>
				</div>
			</Link>
			<p className="truncate px-0.5 pt-3 text-[12.5px] text-foreground/60">
				{project.category}
			</p>
			<Heading className="mt-1 break-words px-0.5 font-medium text-[15.5px] text-foreground leading-snug tracking-[-0.01em]">
				<Link className="hover:underline" href={`/projects/${project.id}`}>
					{project.title}
				</Link>
				{project.verified && (
					<>
						{" "}
						<VerifiedMark domain={project.verified.domain} />
					</>
				)}
			</Heading>
			<p className="mt-1.5 line-clamp-2 px-0.5 text-[13.5px] text-foreground/60 leading-relaxed">
				{project.tagline}
			</p>
			<div className="mt-3 flex min-w-0 items-center justify-between gap-3 px-0.5">
				<Link
					className="flex min-w-0 items-center gap-2 text-[13px] text-foreground/60 hover:text-foreground"
					href={`/people/${project.owner.handle}`}
				>
					<span className={`${AVATAR} size-6 text-[10px]`}>
						{project.owner.name.slice(0, 1).toUpperCase()}
					</span>
					<span className="truncate">{project.owner.name}</span>
				</Link>
				<div className="flex shrink-0 items-center gap-1">
					{project.demoUrl && (
						<a
							aria-label={`Open ${project.title} live demo`}
							className={ICON_LINK}
							href={project.demoUrl}
							rel="noopener noreferrer"
							target="_blank"
						>
							<Globe2 className="size-3.5" />
						</a>
					)}
					{project.sourceUrl && (
						<a
							aria-label={`Open ${project.title} source code`}
							className={ICON_LINK}
							href={project.sourceUrl}
							rel="noopener noreferrer"
							target="_blank"
						>
							<Code2 className="size-3.5" />
						</a>
					)}
				</div>
			</div>
		</article>
	);
}
