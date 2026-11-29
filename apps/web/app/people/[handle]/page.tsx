import type { PublicPersonResult } from "@updatenight/types";
import {
	ArrowUpRight,
	Globe2,
	MapPin,
	Sparkles,
	UserRound,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EmptyState } from "@/src/components/community/empty-state";
import { ProjectCard } from "@/src/components/community/project-card";
import { NetworkLayout } from "@/src/components/network-layout";
import { PageShare } from "@/src/components/share/page-share";
import { serverFetch } from "@/src/lib/server-api";
import { NO_INDEX } from "@/src/lib/site";

export const metadata: Metadata = {
	robots: NO_INDEX,
	title: "Builder profile",
};

async function getPerson(handle: string): Promise<PublicPersonResult | null> {
	try {
		return await serverFetch<PublicPersonResult>(
			`/api/community/people/${encodeURIComponent(handle)}`
		);
	} catch {
		return null;
	}
}

export default async function PersonPage({
	params,
}: {
	params: Promise<{ handle: string }>;
}) {
	const { handle } = await params;
	const result = await getPerson(handle);
	if (!result) {
		notFound();
	}
	const { profile, projects, posts } = result;

	return (
		<NetworkLayout
			active="talent"
			rightRail={
				<div className="space-y-4">
					<section className="rounded-2xl border border-border/70 bg-card p-4">
						<p className="font-semibold text-sm">Skills</p>
						<div className="mt-3 flex flex-wrap gap-1.5">
							{profile.skills.length > 0 ? (
								profile.skills.map((skill) => (
									<span
										className="rounded-full border border-border/70 px-2.5 py-1 text-[10px] text-foreground/60"
										key={skill}
									>
										{skill}
									</span>
								))
							) : (
								<span className="text-foreground/45 text-xs">
									Skills not added yet.
								</span>
							)}
						</div>
					</section>
					{profile.websiteUrl && (
						<a
							className="flex items-center justify-between gap-2 rounded-2xl border border-border/70 bg-card p-4 text-sm transition-colors hover:border-foreground/20"
							href={profile.websiteUrl}
							rel="noopener noreferrer"
							target="_blank"
						>
							<span className="inline-flex items-center gap-2">
								<Globe2 className="size-4 text-foreground/45" />
								Personal website
							</span>
							<ArrowUpRight className="size-3.5 text-foreground/40" />
						</a>
					)}
				</div>
			}
		>
			<div>
				<div className="relative overflow-hidden rounded-2xl border border-border/60 bg-gradient-to-br from-foreground/[0.07] via-foreground/[0.025] to-transparent p-6 sm:p-8">
					<div className="absolute -top-16 -right-14 size-56 rounded-full bg-foreground/[0.035] blur-3xl" />
					<div className="relative flex flex-wrap items-end justify-between gap-5">
						<div className="flex min-w-0 items-end gap-4">
							<div className="flex size-20 shrink-0 items-center justify-center rounded-[26px] border border-border/70 bg-card font-semibold text-3xl text-foreground/70 shadow-sm">
								{profile.displayName.slice(0, 1).toUpperCase()}
							</div>
							<div className="min-w-0 pb-1">
								<div className="flex flex-wrap items-center gap-2">
									<h1 className="truncate font-semibold text-2xl tracking-[-0.04em] sm:text-3xl">
										{profile.displayName}
									</h1>
									{profile.openToWork && (
										<span className="rounded-full bg-emerald-500/10 px-2 py-1 font-medium text-[10px] text-emerald-700 dark:text-emerald-300">
											Open to work
										</span>
									)}
								</div>
								<p className="mt-1 text-foreground/45 text-sm">
									@{profile.handle}
								</p>
							</div>
						</div>
						{profile.location && (
							<span className="inline-flex items-center gap-1.5 text-foreground/45 text-xs">
								<MapPin className="size-3.5" />
								{profile.location}
							</span>
						)}
					</div>
					<p className="relative mt-5 max-w-2xl font-medium text-base text-foreground/75 sm:text-lg">
						{profile.headline || "Software builder"}
					</p>
					{profile.bio && (
						<p className="relative mt-2 max-w-2xl whitespace-pre-wrap text-foreground/55 text-sm leading-relaxed">
							{profile.bio}
						</p>
					)}
					<div className="relative mt-4 flex flex-wrap items-center gap-2 text-foreground/45 text-xs">
						<span className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-background/50 px-2.5 py-1.5">
							<UserRound className="size-3.5" />
							{profile.accountType === "employer" ? "Employer" : "Builder"}
						</span>
						<span className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-background/50 px-2.5 py-1.5">
							<Sparkles className="size-3.5" />
							{projects.length} {projects.length === 1 ? "project" : "projects"}
						</span>
						<PageShare
							className="ml-auto"
							kind="person"
							path={`/people/${encodeURIComponent(profile.handle)}`}
							title={profile.displayName}
						/>
					</div>
				</div>

				<div className="mt-7 flex items-center justify-between gap-3">
					<div>
						<h2 className="font-semibold text-lg tracking-tight">Work</h2>
						<p className="mt-1 text-foreground/45 text-xs">
							Projects and apps by {profile.displayName}
						</p>
					</div>
					<Link
						className="text-foreground/45 text-xs hover:text-foreground"
						href="/projects"
					>
						Explore all
					</Link>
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
							actionHref="/projects"
							actionLabel="Explore projects"
							description="Projects this builder publishes will show up here."
							icon={Sparkles}
							title="More work is on the way"
						/>
					</div>
				)}

				{posts.length > 0 && (
					<section className="mt-8">
						<h2 className="font-semibold text-lg tracking-tight">
							Build notes
						</h2>
						<div className="mt-3 space-y-3">
							{posts.map((post) => (
								<article
									className="rounded-2xl border border-border/70 bg-card p-4"
									key={post.id}
								>
									<p className="whitespace-pre-wrap text-foreground/75 text-sm leading-relaxed">
										{post.body}
									</p>
									<div className="mt-3 flex flex-wrap items-center gap-2 text-[10px] text-foreground/40">
										<time dateTime={post.createdAt}>
											{new Date(post.createdAt).toLocaleDateString("en-SG", {
												day: "numeric",
												month: "short",
											})}
										</time>
										<span>·</span>
										<span>{post.likeCount} appreciations</span>
									</div>
								</article>
							))}
						</div>
					</section>
				)}
			</div>
		</NetworkLayout>
	);
}
