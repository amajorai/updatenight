import type { ShowcaseProject } from "@updatenight/types";
import { ArrowUpRight, Code2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ProjectArtwork } from "@/src/components/community/project-card";
import { RailNote } from "@/src/components/community/rail-note";
import {
	AVATAR,
	EYEBROW,
	PRIMARY_ACTION,
	QUIET_LINK,
	RULED,
	SECONDARY_ACTION,
	SECTION_TITLE,
	TAG,
} from "@/src/components/gallery/gallery-classes";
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

	const typeLabel = project.type.replace("-", " ");

	return (
		<NetworkLayout
			active="projects"
			rightRail={
				<div className="space-y-4">
					<section className="rounded-2xl bg-frame p-5">
						<p className={EYEBROW}>Built by</p>
						<Link
							className="mt-3 flex items-center gap-3"
							href={`/people/${project.owner.handle}`}
						>
							<span className={`${AVATAR} size-10 bg-background text-sm`}>
								{project.owner.name.slice(0, 1).toUpperCase()}
							</span>
							<span className="min-w-0">
								<span className="block truncate font-medium text-[14px]">
									{project.owner.name}
								</span>
								<span className="mt-0.5 block truncate text-[12.5px] text-foreground/45">
									@{project.owner.handle}
								</span>
							</span>
						</Link>
						<Link
							className={`${QUIET_LINK} mt-4`}
							href={`/people/${project.owner.handle}`}
						>
							See their other work
						</Link>
					</section>
					<RailNote
						href="/talent"
						linkLabel="Discover builders"
						title="Built with curiosity"
					>
						Follow the maker to catch progress updates and future launches.
					</RailNote>
				</div>
			}
		>
			<article>
				<nav aria-label="Breadcrumb" className="text-[13px] text-foreground/45">
					<Link className="hover:text-foreground" href="/projects">
						Projects
					</Link>
					<span aria-hidden="true" className="mx-2 text-foreground/25">
						/
					</span>
					<Link
						className="hover:text-foreground"
						href={`/projects?category=${encodeURIComponent(project.category)}`}
					>
						{project.category}
					</Link>
				</nav>

				<header className="mt-6 mb-8 flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
					<div className="min-w-0">
						<h1 className="break-words font-display font-normal text-[44px] text-foreground leading-[0.95] tracking-[-0.01em] sm:text-[60px]">
							{project.title}
						</h1>
						<p className="mt-3 max-w-xl text-[16px] text-foreground/60 leading-relaxed">
							{project.tagline}
						</p>
					</div>
					<div className="flex flex-wrap items-center gap-2">
						{project.demoUrl && (
							<a
								className={PRIMARY_ACTION}
								href={project.demoUrl}
								rel="noopener noreferrer"
								target="_blank"
							>
								Visit live project
								<ArrowUpRight aria-hidden="true" className="size-4" />
							</a>
						)}
						{project.sourceUrl && (
							<a
								className={SECONDARY_ACTION}
								href={project.sourceUrl}
								rel="noopener noreferrer"
								target="_blank"
							>
								<Code2 aria-hidden="true" className="size-4" />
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
				</header>

				<ProjectArtwork
					className="aspect-[16/10] rounded-3xl px-4 sm:aspect-[16/9] sm:px-12"
					project={project}
				/>

				<div className="mt-10 grid gap-10 md:grid-cols-[minmax(0,1fr)_240px]">
					<section>
						<h2 className={`${SECTION_TITLE} mb-2.5`}>About this project</h2>
						<p className="whitespace-pre-wrap text-[15.5px] text-foreground/70 leading-[1.7]">
							{project.description}
						</p>
					</section>
					<aside className="space-y-5">
						<dl className={`${RULED} divide-y divide-border text-[14px]`}>
							<div className="flex justify-between gap-4 px-4 py-3">
								<dt className="text-foreground/50">Type</dt>
								<dd className="truncate text-right capitalize">{typeLabel}</dd>
							</div>
							<div className="flex justify-between gap-4 px-4 py-3">
								<dt className="text-foreground/50">Category</dt>
								<dd className="truncate text-right">{project.category}</dd>
							</div>
						</dl>
						{project.tags.length > 0 && (
							<div className="flex flex-wrap gap-1.5">
								{project.tags.map((tag) => (
									<span className={TAG} key={tag}>
										{tag}
									</span>
								))}
							</div>
						)}
					</aside>
				</div>
			</article>
		</NetworkLayout>
	);
}
