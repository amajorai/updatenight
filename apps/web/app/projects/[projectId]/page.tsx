import type { ShowcaseProject } from "@updatenight/types";
import { ArrowLeft, ArrowUpRight, Code2, Globe2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ProjectArtwork } from "@/src/components/community/project-card";
import { NetworkLayout } from "@/src/components/network-layout";
import { PageShare } from "@/src/components/share/page-share";
import { serverFetch } from "@/src/lib/server-api";
import { NO_INDEX } from "@/src/lib/site";

export const metadata: Metadata = {
	robots: NO_INDEX,
	title: "Project",
};

async function getProject(projectId: string): Promise<ShowcaseProject | null> {
	try {
		return await serverFetch<ShowcaseProject>(
			`/api/community/projects/${projectId}`
		);
	} catch {
		return null;
	}
}

export default async function ProjectPage({
	params,
}: {
	params: Promise<{ projectId: string }>;
}) {
	const { projectId } = await params;
	const project = await getProject(projectId);
	if (!project) {
		notFound();
	}

	return (
		<NetworkLayout
			active="projects"
			rightRail={
				<div className="space-y-4">
					<section className="rounded-2xl border border-border/70 bg-card p-4">
						<p className="font-medium text-[10px] text-foreground/40 uppercase tracking-[0.12em]">
							Built by
						</p>
						<Link
							className="mt-3 flex items-center gap-2.5"
							href={`/people/${project.owner.handle}`}
						>
							<span className="flex size-10 items-center justify-center rounded-full bg-foreground/7 font-semibold text-foreground/65 text-xs">
								{project.owner.name.slice(0, 1).toUpperCase()}
							</span>
							<span className="min-w-0">
								<span className="block truncate font-semibold text-sm">
									{project.owner.name}
								</span>
								<span className="mt-0.5 block truncate text-foreground/45 text-xs">
									@{project.owner.handle}
								</span>
							</span>
						</Link>
						<Link
							className="mt-3 inline-flex items-center gap-1 font-semibold text-xs hover:underline"
							href={`/people/${project.owner.handle}`}
						>
							See their other work <ArrowUpRight className="size-3.5" />
						</Link>
					</section>
					<section className="rounded-2xl border border-border/70 bg-card p-4">
						<p className="font-semibold text-sm">Built with curiosity</p>
						<p className="mt-1.5 text-foreground/50 text-xs leading-relaxed">
							Follow the maker to catch progress updates and future launches.
						</p>
						<Link
							className="mt-3 inline-flex items-center gap-1 font-semibold text-xs hover:underline"
							href="/talent"
						>
							Discover builders <ArrowUpRight className="size-3.5" />
						</Link>
					</section>
				</div>
			}
		>
			<div>
				<Link
					className="mb-4 inline-flex items-center gap-1.5 text-foreground/45 text-xs transition-colors hover:text-foreground"
					href="/projects"
				>
					<ArrowLeft className="size-3.5" />
					All projects
				</Link>
				<div className="overflow-hidden rounded-2xl border border-border/70 bg-card">
					<ProjectArtwork project={project} />
					<div className="p-5 sm:p-7">
						<div className="flex flex-wrap items-center gap-2">
							<span className="rounded-full bg-foreground/5 px-2.5 py-1 font-medium text-[10px] text-foreground/60">
								{project.type.replace("-", " ")}
							</span>
							<span className="rounded-full bg-foreground/5 px-2.5 py-1 text-[10px] text-foreground/55">
								{project.category}
							</span>
						</div>
						<h1 className="mt-4 font-semibold text-3xl tracking-[-0.04em] sm:text-4xl">
							{project.title}
						</h1>
						<p className="mt-2 max-w-2xl text-base text-foreground/60 leading-relaxed">
							{project.tagline}
						</p>
						<Link
							className="mt-4 inline-flex items-center gap-2 text-sm hover:underline"
							href={`/people/${project.owner.handle}`}
						>
							<span className="flex size-7 items-center justify-center rounded-full bg-foreground/7 font-semibold text-[10px] text-foreground/65">
								{project.owner.name.slice(0, 1).toUpperCase()}
							</span>
							{project.owner.name}
						</Link>
						<div className="mt-6 flex flex-wrap gap-2">
							{project.demoUrl && (
								<a
									className="inline-flex h-10 items-center gap-2 rounded-full bg-foreground px-4 font-semibold text-background text-xs transition-opacity hover:opacity-80"
									href={project.demoUrl}
									rel="noopener noreferrer"
									target="_blank"
								>
									<Globe2 className="size-3.5" />
									Visit live project
								</a>
							)}
							{project.sourceUrl && (
								<a
									className="inline-flex h-10 items-center gap-2 rounded-full border border-border px-4 font-semibold text-xs transition-colors hover:bg-foreground/5"
									href={project.sourceUrl}
									rel="noopener noreferrer"
									target="_blank"
								>
									<Code2 className="size-3.5" />
									View source
								</a>
							)}
							<PageShare
								kind="project"
								path={`/projects/${encodeURIComponent(projectId)}`}
								tagline={project.tagline}
								title={project.title}
								triggerClassName="h-10"
							/>
						</div>
						<div className="mt-7 border-border/60 border-t pt-6">
							<h2 className="font-semibold text-base">About this project</h2>
							<p className="mt-3 whitespace-pre-wrap text-foreground/65 text-sm leading-relaxed">
								{project.description}
							</p>
						</div>
						{project.tags.length > 0 && (
							<div className="mt-6 flex flex-wrap gap-2">
								{project.tags.map((tag) => (
									<span
										className="rounded-full border border-border px-3 py-1.5 text-foreground/55 text-xs"
										key={tag}
									>
										{tag}
									</span>
								))}
							</div>
						)}
					</div>
				</div>
			</div>
		</NetworkLayout>
	);
}
