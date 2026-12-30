import type { PageResult, ShowcaseProject } from "@updatenight/types";
import {
	NativeSelect,
	NativeSelectOption,
} from "@updatenight/ui/components/native-select";
import { FolderKanban, Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/src/components/community/empty-state";
import { ProjectCard } from "@/src/components/community/project-card";
import { RailNote } from "@/src/components/community/rail-note";
import {
	PRIMARY_ACTION,
	pillClass,
	SECONDARY_ACTION,
	SECTION_TITLE,
} from "@/src/components/gallery/gallery-classes";
import { NetworkLayout } from "@/src/components/network-layout";
import { PageHeader } from "@/src/components/page-header";
import { sectionRobots } from "@/src/lib/community-sections-data";
import { serverFetch } from "@/src/lib/server-api";

const PAGE_METADATA: Metadata = {
	title: "Projects",
	description:
		"Discover apps, developer tools, websites, and open-source work made by builders.",
};

// Indexed and listed in the sitemap once the section has 3 or more real
// entries (src/lib/community-sections.ts).
export async function generateMetadata(): Promise<Metadata> {
	return { ...PAGE_METADATA, robots: await sectionRobots("projects") };
}

const categories = [
	{ label: "All work", value: "" },
	{ label: "AI", value: "AI" },
	{ label: "Developer tools", value: "Developer tools" },
	{ label: "Productivity", value: "Productivity" },
	{ label: "Open source", value: "Open source" },
] as const;

async function getProjects(
	query: URLSearchParams
): Promise<PageResult<ShowcaseProject>> {
	try {
		return await serverFetch<PageResult<ShowcaseProject>>(
			`/api/community/projects?${query.toString()}`
		);
	} catch {
		return { items: [], limit: 24, page: 1, total: 0 };
	}
}

function ProjectsRail() {
	return (
		<div className="space-y-4">
			<RailNote
				href="/portfolio"
				linkLabel="Add your work"
				title="Share a project"
			>
				Each project gets a page with its live app and code.
			</RailNote>
			<RailNote
				href="/launches/new"
				linkLabel="Schedule a launch"
				title="Launch your project"
			>
				Pick a day and let members vote for it.
			</RailNote>
			<RailNote href="/talent" linkLabel="Find people" title="Looking to hire?">
				Search people by skill and see what they shipped.
			</RailNote>
		</div>
	);
}

export default async function ProjectsPage({
	searchParams,
}: {
	searchParams: Promise<{ category?: string; q?: string; type?: string }>;
}) {
	const params = await searchParams;
	const search = new URLSearchParams();
	if (params.q) {
		search.set("q", params.q);
	}
	if (params.category) {
		search.set("category", params.category);
	}
	if (
		params.type === "app" ||
		params.type === "tool" ||
		params.type === "website" ||
		params.type === "open-source"
	) {
		search.set("type", params.type);
	}
	search.set("limit", "24");
	const { items: projects, total } = await getProjects(search);

	return (
		<NetworkLayout active="projects" rightRail={<ProjectsRail />}>
			<div>
				<PageHeader
					actions={
						<Link className={PRIMARY_ACTION} href="/portfolio">
							Add a project
						</Link>
					}
					subtitle="Find great projects. Get yours found."
					title="Projects"
				/>

				<search className="mt-8">
					<form action="/projects" className="flex flex-col gap-2 sm:flex-row">
						<label className="sr-only" htmlFor="project-search">
							Search projects
						</label>
						<div className="flex h-10 min-w-0 shrink-0 items-center gap-2.5 rounded-full bg-frame px-4 transition-colors focus-within:ring-2 focus-within:ring-ring hover:bg-frame-hover sm:flex-1">
							<Search
								aria-hidden="true"
								className="size-4 shrink-0 text-foreground/40"
							/>
							<input
								className="min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-foreground/40"
								defaultValue={params.q}
								id="project-search"
								maxLength={100}
								name="q"
								placeholder="Search apps, tags, or builders"
							/>
						</div>
						<label className="sr-only" htmlFor="project-type-filter">
							Filter by project type
						</label>
						<NativeSelect
							defaultValue={params.type ?? ""}
							id="project-type-filter"
							name="type"
						>
							<NativeSelectOption value="">Every type</NativeSelectOption>
							<NativeSelectOption value="app">Apps</NativeSelectOption>
							<NativeSelectOption value="tool">
								Developer tools
							</NativeSelectOption>
							<NativeSelectOption value="website">Websites</NativeSelectOption>
							<NativeSelectOption value="open-source">
								Open source
							</NativeSelectOption>
						</NativeSelect>
						{params.category && (
							<input name="category" type="hidden" value={params.category} />
						)}
						<button className={SECONDARY_ACTION} type="submit">
							Search
						</button>
					</form>
				</search>

				<div className="mt-4 flex flex-wrap gap-1.5">
					{categories.map((category) => {
						const href = new URLSearchParams();
						if (params.q) {
							href.set("q", params.q);
						}
						if (category.value) {
							href.set("category", category.value);
						}
						if (params.type) {
							href.set("type", params.type);
						}
						const isActive = (params.category ?? "") === category.value;
						return (
							<Link
								aria-current={isActive ? "page" : undefined}
								className={pillClass(isActive)}
								href={`/projects${href.size ? `?${href.toString()}` : ""}`}
								key={category.value || "all"}
							>
								{category.label}
							</Link>
						);
					})}
				</div>

				<div className="mt-10 flex items-baseline justify-between gap-3">
					<h2 className={SECTION_TITLE}>{params.category || "All projects"}</h2>
					<span className="flex items-center gap-1 text-[13px] text-foreground/45">
						<span>{total}</span>
						<span>{total === 1 ? "project" : "projects"}</span>
					</span>
				</div>
				{projects.length > 0 ? (
					<div className="mt-4 grid grid-cols-1 gap-x-5 gap-y-9 sm:grid-cols-2">
						{projects.map((project) => (
							<ProjectCard key={project.id} project={project} />
						))}
					</div>
				) : (
					<div className="mt-4">
						<EmptyState
							actionHref="/portfolio"
							actionLabel="Publish your first project"
							description="Add yours and it shows up here."
							icon={FolderKanban}
							title="No projects yet"
						/>
					</div>
				)}
			</div>
		</NetworkLayout>
	);
}
