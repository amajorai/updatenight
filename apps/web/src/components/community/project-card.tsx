import type { BuildCoverStyle, ShowcaseProject } from "@updatenight/types";
import { ArrowUpRight, Code2, ExternalLink, Globe2 } from "lucide-react";
import Link from "next/link";

const coverStyles: Record<BuildCoverStyle, string> = {
	blue: "bg-gradient-to-br from-sky-200 via-blue-100 to-indigo-200",
	mint: "bg-gradient-to-br from-emerald-100 via-teal-100 to-lime-100",
	orange: "bg-gradient-to-br from-orange-200 via-amber-100 to-rose-100",
	violet: "bg-gradient-to-br from-violet-200 via-fuchsia-100 to-indigo-100",
};

const projectTypeLabels = {
	app: "App",
	tool: "Tool",
	website: "Website",
	"open-source": "Open source",
} as const;

const chartBars = [
	{ id: "first", height: 34 },
	{ id: "second", height: 58 },
	{ id: "third", height: 44 },
	{ id: "fourth", height: 76 },
	{ id: "fifth", height: 52 },
	{ id: "sixth", height: 88 },
	{ id: "seventh", height: 66 },
	{ id: "eighth", height: 100 },
] as const;

export function ProjectArtwork({ project }: { project: ShowcaseProject }) {
	return (
		<div
			aria-hidden="true"
			className={`relative isolate aspect-[1.55] overflow-hidden rounded-t-[inherit] p-4 sm:p-5 ${coverStyles[project.coverStyle]}`}
		>
			<div className="absolute -top-14 -right-10 size-48 rounded-full bg-white/30 blur-2xl" />
			<div className="absolute -bottom-24 -left-8 size-52 rounded-full bg-black/5 blur-3xl" />
			<div className="relative mx-auto flex h-full w-full max-w-[390px] translate-y-1 flex-col overflow-hidden rounded-xl border border-black/10 bg-white/85 p-3 shadow-[0_20px_50px_-24px_rgba(20,20,35,0.5)] backdrop-blur sm:p-4">
				<div className="flex items-center justify-between border-black/6 border-b pb-2.5">
					<div className="flex items-center gap-1.5">
						<span className="size-1.5 rounded-full bg-black/15" />
						<span className="size-1.5 rounded-full bg-black/15" />
						<span className="size-1.5 rounded-full bg-black/15" />
					</div>
					<div className="h-1.5 w-16 rounded-full bg-black/8" />
				</div>
				<div className="grid min-h-0 flex-1 grid-cols-[38px_1fr] gap-3 pt-3">
					<div className="flex flex-col items-center gap-2 rounded-lg bg-black/[0.035] py-2">
						<span className="size-3 rounded bg-black/12" />
						<span className="size-3 rounded bg-black/8" />
						<span className="size-3 rounded bg-black/8" />
						<span className="size-3 rounded bg-black/8" />
					</div>
					<div className="flex min-w-0 flex-col">
						<div className="h-2 w-1/3 rounded-full bg-black/12" />
						<div className="mt-2 truncate font-semibold text-[10px] text-black/75 sm:text-xs">
							{project.title}
						</div>
						<div className="mt-3 grid flex-1 grid-cols-3 gap-1.5">
							<div className="rounded-md bg-black/[0.045] p-1.5">
								<span className="block h-1 w-7 rounded-full bg-black/10" />
								<span className="mt-2 block h-3 w-8 rounded-sm bg-black/12" />
							</div>
							<div className="rounded-md bg-black/[0.045] p-1.5">
								<span className="block h-1 w-5 rounded-full bg-black/10" />
								<span className="mt-2 block h-3 w-6 rounded-sm bg-black/12" />
							</div>
							<div className="rounded-md bg-black/[0.045] p-1.5">
								<span className="block h-1 w-7 rounded-full bg-black/10" />
								<span className="mt-2 block h-3 w-8 rounded-sm bg-black/12" />
							</div>
						</div>
						<div className="mt-2 flex flex-1 items-end gap-1 rounded-md bg-black/[0.035] px-2 pt-2">
							{chartBars.map(({ height, id }) => (
								<span
									className="flex-1 rounded-t-sm bg-black/20"
									key={id}
									style={{ height: `${height}%` }}
								/>
							))}
						</div>
					</div>
				</div>
			</div>
			<div className="absolute right-5 bottom-4 rounded-full border border-black/10 bg-white/80 px-2.5 py-1 font-medium text-[9px] text-black/55 backdrop-blur">
				{project.category}
			</div>
		</div>
	);
}

export function ProjectCard({ project }: { project: ShowcaseProject }) {
	return (
		<article className="group overflow-hidden rounded-2xl border border-border/70 bg-card transition-colors hover:border-foreground/20">
			<Link
				aria-label={`View ${project.title} project`}
				className="block rounded-t-[inherit] focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2"
				href={`/projects/${project.id}`}
			>
				<ProjectArtwork project={project} />
			</Link>
			<div className="p-4">
				<div className="mb-2 flex items-center justify-between gap-3">
					<span className="inline-flex items-center gap-1.5 rounded-full bg-foreground/5 px-2 py-1 font-medium text-[10px] text-foreground/65">
						<Code2 className="size-3" />
						{projectTypeLabels[project.type]}
					</span>
					<span className="truncate text-foreground/40 text-xs">
						{project.category}
					</span>
				</div>
				<Link
					className="group/title inline-flex items-center gap-1 font-semibold text-[15px] tracking-tight hover:underline"
					href={`/projects/${project.id}`}
				>
					{project.title}
					<ArrowUpRight className="size-3.5 opacity-0 transition-opacity group-hover/title:opacity-60" />
				</Link>
				<p className="mt-1 line-clamp-2 min-h-10 text-foreground/55 text-sm leading-relaxed">
					{project.tagline}
				</p>
				<div className="mt-3 flex min-w-0 items-center justify-between gap-3 border-border/60 border-t pt-3">
					<Link
						className="flex min-w-0 items-center gap-2 text-foreground/60 text-xs hover:text-foreground"
						href={`/people/${project.owner.handle}`}
					>
						<span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-foreground/7 font-semibold text-[10px] text-foreground/60">
							{project.owner.name.slice(0, 1).toUpperCase()}
						</span>
						<span className="truncate">{project.owner.name}</span>
					</Link>
					<div className="flex shrink-0 items-center gap-2">
						{project.demoUrl && (
							<a
								aria-label={`Open ${project.title} live demo`}
								className="rounded-full p-1.5 text-foreground/45 transition-colors hover:bg-foreground/5 hover:text-foreground"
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
								className="rounded-full p-1.5 text-foreground/45 transition-colors hover:bg-foreground/5 hover:text-foreground"
								href={project.sourceUrl}
								rel="noopener noreferrer"
								target="_blank"
							>
								<Code2 className="size-3.5" />
							</a>
						)}
						<ExternalLink className="size-3.5 text-foreground/35" />
					</div>
				</div>
			</div>
		</article>
	);
}
