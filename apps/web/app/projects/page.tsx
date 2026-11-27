import type { PageResult, ShowcaseProject } from "@updatenight/types";
import { buttonVariants } from "@updatenight/ui/components/button";
import {
	NativeSelect,
	NativeSelectOption,
} from "@updatenight/ui/components/native-select";
import { ArrowUpRight, FolderKanban, Search, UsersRound } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/src/components/community/empty-state";
import { ProjectCard } from "@/src/components/community/project-card";
import { NetworkLayout } from "@/src/components/network-layout";
import { serverFetch } from "@/src/lib/server-api";
import { NO_INDEX } from "@/src/lib/site";

export const metadata: Metadata = {
	robots: NO_INDEX,
	title: "Projects",
	description:
		"Discover apps, developer tools, websites, and open-source work made by builders.",
};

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
			<section className="rounded-2xl border border-border/70 bg-card p-4">
				<FolderKanban className="size-4 text-foreground/45" />
				<p className="mt-3 font-semibold text-sm">Software, in the open</p>
				<p className="mt-1.5 text-foreground/50 text-xs leading-relaxed">
					Browse launches and works in progress. Each project has a page to
					share the live app, code, and story.
				</p>
				<Link
					className="mt-3 inline-flex items-center gap-1 font-semibold text-xs hover:underline"
					href="/portfolio"
				>
					Add your work <ArrowUpRight className="size-3.5" />
				</Link>
			</section>
			<section className="rounded-2xl bg-foreground p-4 text-background">
				<UsersRound className="size-4 text-background/70" />
				<p className="mt-3 font-semibold text-sm">
					Hiring for your next build?
				</p>
				<p className="mt-1.5 text-background/65 text-xs leading-relaxed">
					Search builders by skill and see what they have shipped.
				</p>
				<Link
					className="mt-3 inline-flex items-center gap-1 font-semibold text-xs hover:underline"
					href="/talent"
				>
					Find a builder <ArrowUpRight className="size-3.5" />
				</Link>
			</section>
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
				<div className="flex flex-wrap items-end justify-between gap-4">
					<div>
						<p className="font-medium text-[10px] text-foreground/40 uppercase tracking-[0.14em]">
							Builder network / Projects
						</p>
						<h1 className="mt-2 font-semibold text-3xl tracking-[-0.04em] sm:text-4xl">
							Made by builders.
						</h1>
						<p className="mt-2 max-w-xl text-foreground/55 text-sm leading-relaxed">
							Find the apps people are shipping and the small details that make
							them worth knowing.
						</p>
					</div>
					<Link
						className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-foreground px-4 font-semibold text-background text-xs transition-opacity hover:opacity-80"
						href="/portfolio"
					>
						Add a project
					</Link>
				</div>

				<search className="mt-6">
					<form action="/projects" className="flex flex-col gap-2 sm:flex-row">
						<label className="sr-only" htmlFor="project-search">
							Search projects
						</label>
						<div className="flex h-11 min-w-0 flex-1 items-center gap-2.5 rounded-xl border border-border bg-card px-3.5 focus-within:ring-2 focus-within:ring-ring">
							<Search className="size-4 shrink-0 text-foreground/40" />
							<input
								className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-foreground/35"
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
						<button className={buttonVariants({ size: "lg" })} type="submit">
							Search
						</button>
					</form>
				</search>

				<div className="mt-4 flex flex-wrap gap-2">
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
								className={
									isActive
										? "rounded-full bg-foreground px-3 py-1.5 font-medium text-background text-xs"
										: "rounded-full border border-border px-3 py-1.5 font-medium text-foreground/55 text-xs transition-colors hover:border-foreground/25 hover:text-foreground"
								}
								href={`/projects${href.size ? `?${href.toString()}` : ""}`}
								key={category.value || "all"}
							>
								{category.label}
							</Link>
						);
					})}
				</div>

				<div className="mt-6 flex items-center justify-between gap-3">
					<h2 className="font-semibold text-base">
						{params.category || "All projects"}
					</h2>
					<span className="flex items-center gap-1 text-foreground/40 text-xs">
						<span>{total}</span>
						<span>{total === 1 ? "project" : "projects"}</span>
					</span>
				</div>
				{projects.length > 0 ? (
					<div className="mt-4 grid gap-4 sm:grid-cols-2">
						{projects.map((project) => (
							<ProjectCard key={project.id} project={project} />
						))}
					</div>
				) : (
					<div className="mt-4">
						<EmptyState
							actionHref="/portfolio"
							actionLabel="Publish your first project"
							description="The project wall is ready. Add a live app, a useful tool, or an open-source experiment."
							icon={FolderKanban}
							title="Nothing here yet"
						/>
					</div>
				)}
			</div>
		</NetworkLayout>
	);
}
