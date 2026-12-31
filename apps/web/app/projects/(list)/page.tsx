import type { PageResult, ShowcaseProject } from "@updatenight/types";
import {
	NativeSelect,
	NativeSelectOption,
} from "@updatenight/ui/components/native-select";
import { FolderKanban, Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/src/components/community/empty-state";
import {
	ListPager,
	NothingListed,
} from "@/src/components/community/list-pager";
import { ProjectCard } from "@/src/components/community/project-card";
import { RailNote } from "@/src/components/community/rail-note";
import { ErrorState } from "@/src/components/error-state";
import {
	PRIMARY_ACTION,
	pillClass,
	SECONDARY_ACTION,
	SECTION_TITLE,
} from "@/src/components/gallery/gallery-classes";
import { ListPlace } from "@/src/components/list-place";
import { NetworkLayout } from "@/src/components/network-layout";
import { PageHeader } from "@/src/components/page-header";
import { sectionRobots } from "@/src/lib/community-sections-data";
import { listHref, pageOf, pagesOf } from "@/src/lib/list-pages";
import { communityListMetadata } from "@/src/lib/seo/community-metadata";
import type { ListMetadataInput, SearchParams } from "@/src/lib/seo/metadata";
import { serverFetch } from "@/src/lib/server-api";

const LIST = {
	path: "/projects",
	title: "Projects",
	description:
		"Discover apps, developer tools, websites, and open-source work made by builders.",
} satisfies ListMetadataInput;

// Indexed and listed in the sitemap once the section has 3 or more real
// entries (src/lib/community-sections.ts).
export async function generateMetadata({
	searchParams,
}: {
	searchParams: Promise<SearchParams>;
}): Promise<Metadata> {
	return communityListMetadata(
		LIST,
		await searchParams,
		await sectionRobots("projects")
	);
}

const categories = [
	{ label: "All work", value: "" },
	{ label: "AI", value: "AI" },
	{ label: "Developer tools", value: "Developer tools" },
	{ label: "Productivity", value: "Productivity" },
	{ label: "Open source", value: "Open source" },
] as const;

/** One page of the list, or null when the API could not answer. */
async function getProjects(
	query: URLSearchParams
): Promise<PageResult<ShowcaseProject> | null> {
	try {
		return await serverFetch<PageResult<ShowcaseProject>>(
			`/api/community/projects?${query.toString()}`
		);
	} catch {
		return null;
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

/** One page of the projects, or why there are none on it. */
function ProjectPage({
	filters,
	page,
	result,
}: {
	filters: Record<string, string>;
	page: number;
	result: PageResult<ShowcaseProject>;
}) {
	if (result.items.length === 0) {
		return (
			<NothingListed
				filters={filters}
				noun="projects"
				path="/projects"
				total={result.total}
			>
				<EmptyState
					actionHref="/portfolio"
					actionLabel="Publish your first project"
					description="Add yours and it shows up here."
					icon={FolderKanban}
					title="No projects yet"
				/>
			</NothingListed>
		);
	}
	return (
		<>
			<ListPlace key={listHref("/projects", filters, page)} />
			<div className="grid grid-cols-1 gap-x-5 gap-y-9 sm:grid-cols-2">
				{result.items.map((project) => (
					<ProjectCard key={project.id} project={project} />
				))}
			</div>
			<ListPager
				filters={filters}
				page={page}
				pages={pagesOf(result.total, result.limit)}
				path="/projects"
			/>
		</>
	);
}

export default async function ProjectsPage({
	searchParams,
}: {
	searchParams: Promise<{
		category?: string;
		page?: string;
		q?: string;
		type?: string;
	}>;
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
	const page = pageOf(params.page);
	const filters = Object.fromEntries(search);
	search.set("limit", "24");
	search.set("page", String(page));
	const result = await getProjects(search);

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
					<form
						action="/projects"
						className="flex flex-col gap-2 sm:flex-row"
						key={listHref("/projects", filters)}
					>
						<label className="sr-only" htmlFor="project-search">
							Search projects
						</label>
						<div className="flex h-10 min-w-0 shrink-0 items-center gap-2.5 rounded-full bg-frame px-4 transition-colors focus-within:ring-2 focus-within:ring-ring hover:bg-frame-hover sm:flex-1">
							<Search
								aria-hidden="true"
								className="size-4 shrink-0 text-foreground/40"
							/>
							<input
								className="min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-foreground/60"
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
						const isActive =
							(params.category ?? "").trim().toLowerCase() ===
							category.value.toLowerCase();
						return (
							<Link
								aria-current={isActive ? "page" : undefined}
								className={pillClass(isActive)}
								href={listHref("/projects", {
									...filters,
									category: category.value,
								})}
								key={category.value || "all"}
							>
								{category.label}
							</Link>
						);
					})}
				</div>

				<div className="mt-10 flex items-baseline justify-between gap-3">
					<h2 className={SECTION_TITLE}>{params.category || "All projects"}</h2>
					{result && (
						<span className="flex items-center gap-1 text-[13px] text-foreground/60">
							<span>{result.total}</span>
							<span>{result.total === 1 ? "project" : "projects"}</span>
						</span>
					)}
				</div>
				<div className="mt-4">
					{result ? (
						<ProjectPage filters={filters} page={page} result={result} />
					) : (
						<ErrorState
							description="We could not load the projects right now. Try again in a moment."
							title="The projects did not load"
						/>
					)}
				</div>
			</div>
		</NetworkLayout>
	);
}
