import type {
	BuildEvent,
	PublicBuilderProfile,
	ShowcaseProject,
} from "@updatenight/types";
import {
	ArrowUpRight,
	FlagTriangleRight,
	Sparkles,
	UsersRound,
} from "lucide-react";
import Link from "next/link";

interface ToolItem {
	name: string;
	slug: string;
	tagline: string;
}

export function HomeRail({
	events,
	profiles,
	projects,
	tools,
}: {
	events: BuildEvent[];
	profiles: PublicBuilderProfile[];
	projects: ShowcaseProject[];
	tools: ToolItem[];
}) {
	return (
		<div className="space-y-4">
			{profiles.length > 0 && (
				<section className="rounded-2xl border border-border/70 bg-card p-4">
					<div className="flex items-center justify-between gap-3">
						<p className="font-semibold text-sm">People</p>
						<UsersRound className="size-4 text-foreground/40" />
					</div>
					<div className="mt-4 space-y-3">
						{profiles.slice(0, 3).map((profile) => (
							<Link
								className="flex items-center gap-2.5 rounded-lg py-1 transition-colors hover:bg-foreground/[0.03]"
								href={`/people/${profile.handle}`}
								key={profile.handle}
							>
								<span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-foreground/7 font-semibold text-foreground/65 text-xs">
									{profile.displayName.slice(0, 1).toUpperCase()}
								</span>
								<span className="min-w-0 flex-1">
									<span className="block truncate font-medium text-xs">
										{profile.displayName}
									</span>
									<span className="mt-0.5 block truncate text-[10px] text-foreground/45">
										{profile.headline || "Software builder"}
									</span>
								</span>
								<ArrowUpRight className="size-3.5 text-foreground/35" />
							</Link>
						))}
						<Link
							className="block pt-1 font-semibold text-xs hover:underline"
							href="/talent"
						>
							View all <ArrowUpRight className="inline size-3.5" />
						</Link>
					</div>
				</section>
			)}

			{events.length > 0 && (
				<section className="rounded-2xl border border-border/70 bg-card p-4">
					<div className="flex items-center justify-between gap-3">
						<p className="font-semibold text-sm">Challenges</p>
						<FlagTriangleRight className="size-4 text-foreground/40" />
					</div>
					<div className="mt-3 space-y-3">
						{events.slice(0, 2).map((event) => (
							<div
								className="rounded-xl bg-foreground/[0.035] p-3"
								key={event.id}
							>
								<Link
									className="block font-semibold text-xs hover:underline"
									href={`/events/${event.id}`}
								>
									{event.title}
								</Link>
								<span className="mt-1 block text-[10px] text-foreground/45">
									{new Date(event.startsAt).toLocaleDateString("en-SG", {
										day: "numeric",
										month: "short",
									})}
								</span>
							</div>
						))}
					</div>
					<Link
						className="mt-3 inline-flex items-center gap-1 font-semibold text-xs hover:underline"
						href="/events"
					>
						View all <ArrowUpRight className="size-3.5" />
					</Link>
				</section>
			)}

			{(tools.length > 0 || projects.length > 0) && (
				<section className="rounded-2xl border border-border/70 bg-card p-4">
					<div className="flex items-center justify-between gap-3">
						<div>
							<p className="font-semibold text-sm">Tools</p>
						</div>
						<Sparkles className="size-4 text-foreground/40" />
					</div>
					<div className="mt-3 space-y-2">
						{tools.slice(0, 4).map((tool) => (
							<Link
								className="block rounded-lg px-2 py-1.5 transition-colors hover:bg-foreground/[0.035]"
								href={`/tools/${tool.slug}`}
								key={tool.slug}
							>
								<span className="block truncate font-medium text-xs">
									{tool.name}
								</span>
								<span className="mt-0.5 line-clamp-1 block text-[10px] text-foreground/45">
									{tool.tagline}
								</span>
							</Link>
						))}
						{projects.slice(0, 1).map((project) => (
							<Link
								className="block rounded-lg px-2 py-1.5 transition-colors hover:bg-foreground/[0.035]"
								href={`/projects/${project.id}`}
								key={project.id}
							>
								<span className="block truncate font-medium text-xs">
									{project.title}
								</span>
								<span className="mt-0.5 line-clamp-1 block text-[10px] text-foreground/45">
									{project.tagline}
								</span>
							</Link>
						))}
					</div>
					<Link
						className="mt-2 inline-flex items-center gap-1 font-semibold text-xs hover:underline"
						href="/directory"
					>
						Browse all <ArrowUpRight className="size-3.5" />
					</Link>
				</section>
			)}
		</div>
	);
}
