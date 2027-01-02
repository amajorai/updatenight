import type { ShowcaseProject } from "@updatenight/types";
import { cn } from "@updatenight/ui/lib/utils";
import { ArrowUpRight, Code2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import {
	CARD,
	CARD_ACTION,
	CARD_TEXT,
	ROW,
	RowText,
} from "@/src/components/community/home-rail-parts";
import { ProjectArtwork } from "@/src/components/community/project-card";
import { ProjectDomain } from "@/src/components/community/project-domain";
import { ProjectVerified } from "@/src/components/community/project-verified";
import { RailNote } from "@/src/components/community/rail-note";
import {
	AVATAR,
	PRIMARY_ACTION,
	RULED,
	SECONDARY_ACTION,
	SECTION_TITLE,
	TAG,
} from "@/src/components/gallery/gallery-classes";
import { JsonLd } from "@/src/components/json-ld";
import { NetworkLayout } from "@/src/components/network-layout";
import { PageName } from "@/src/components/page-name";
import { PageShare } from "@/src/components/share/page-share";
import { isNotFoundError } from "@/src/lib/api-error";
import { projectHasContent } from "@/src/lib/community-sections";
import { isCommunitySectionOpen } from "@/src/lib/community-sections-data";
import { projectJsonLd } from "@/src/lib/seo/community-jsonld";
import { projectMetadata } from "@/src/lib/seo/community-metadata";
import { serverFetch } from "@/src/lib/server-api";
import { projectShareSubject } from "@/src/lib/share/subjects";
import { NO_INDEX } from "@/src/lib/site";

/**
 * The project, or null when there is none. Any other failure goes on to the
 * error screen: a project the API could not read is not a missing one.
 */
const getProject = cache(
	async (projectId: string): Promise<ShowcaseProject | null> => {
		try {
			return await serverFetch<ShowcaseProject>(
				`/api/community/projects/${projectId}`
			);
		} catch (error) {
			if (isNotFoundError(error)) {
				return null;
			}
			throw error;
		}
	}
);

// Indexed only while the section is open to search and this page has real
// content (src/lib/community-sections.ts).
const isIndexed = async (project: ShowcaseProject) =>
	projectHasContent(project) && (await isCommunitySectionOpen("projects"));

export async function generateMetadata({
	params,
}: {
	params: Promise<{ projectId: string }>;
}): Promise<Metadata> {
	const { projectId } = await params;
	const found = await getProject(projectId);
	if (!found) {
		return { robots: NO_INDEX, title: "Project" };
	}
	return projectMetadata(found, await isIndexed(found));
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

	const indexed = await isIndexed(project);
	const typeLabel = project.type.replace("-", " ");

	return (
		<NetworkLayout
			active="projects"
			rightRail={
				<div className="space-y-4">
					<section className={CARD}>
						<h2 className={`${SECTION_TITLE} ${CARD_TEXT} pt-2.5 pb-1.5`}>
							Built by
						</h2>
						<Link className={ROW} href={`/people/${project.owner.handle}`}>
							<span className={cn(AVATAR, "size-10 bg-background text-sm")}>
								{project.owner.name.slice(0, 1).toUpperCase()}
							</span>
							<RowText
								line={`@${project.owner.handle}`}
								name={project.owner.name}
							/>
						</Link>
						<Link
							className={CARD_ACTION}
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
			{indexed && <JsonLd data={projectJsonLd(project)} />}
			<article>
				<nav aria-label="Breadcrumb" className="text-[13px] text-foreground/60">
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
							{project.mine ? (
								<PageName id={project.id} kind="project" name={project.title} />
							) : (
								project.title
							)}
						</h1>
						<p className="mt-3 max-w-xl text-[16px] text-foreground/60 leading-relaxed">
							{project.tagline}
						</p>
						{project.verified && (
							<div className="mt-4 flex">
								<ProjectVerified verified={project.verified} />
							</div>
						)}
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
						{project.canVerify && (
							<ProjectDomain
								projectId={project.id}
								verified={Boolean(project.verified)}
							/>
						)}
						<PageShare
							kind="project"
							path={`/projects/${encodeURIComponent(projectId)}`}
							studio={projectShareSubject({ ...project, id: projectId })}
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
					<aside aria-label="Facts" className="space-y-5">
						<dl className={`${RULED} divide-y divide-border text-[14px]`}>
							<div className="flex justify-between gap-4 px-4 py-3">
								<dt className="text-foreground/60">Type</dt>
								<dd className="truncate text-right capitalize">{typeLabel}</dd>
							</div>
							<div className="flex justify-between gap-4 px-4 py-3">
								<dt className="text-foreground/60">Category</dt>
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
