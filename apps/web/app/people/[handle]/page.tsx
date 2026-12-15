import type { FollowState, PublicPersonResult } from "@updatenight/types";
import { EntryLogoTile } from "@updatenight/ui/components/entry-card-media";
import { ArrowUpRight, Globe2, Sparkles } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { EmptyState } from "@/src/components/community/empty-state";
import { CARD, CARD_TEXT } from "@/src/components/community/home-rail-parts";
import { PostBody } from "@/src/components/community/post-body";
import { ProjectCard } from "@/src/components/community/project-card";
import { ProfileReplies } from "@/src/components/community/thread/profile-replies";
import { postPath } from "@/src/components/community/thread/thread-model";
import { FollowBar } from "@/src/components/follows/follow-bar";
import {
	QUIET_LINK,
	RULED,
	SECONDARY_ACTION,
	SECTION_TITLE,
	TAG,
} from "@/src/components/gallery/gallery-classes";
import { NetworkLayout } from "@/src/components/network-layout";
import { PageShare } from "@/src/components/share/page-share";
import { TimeAgo } from "@/src/components/time-ago";
import { UsageCard } from "@/src/components/usage/usage-card";
import { followApiPath } from "@/src/lib/follows";
import { serverFetch } from "@/src/lib/server-api";
import { personShareSubject } from "@/src/lib/share/subjects";
import { hasSessionCookie } from "@/src/lib/shell-viewer";
import { NO_INDEX } from "@/src/lib/site";
import { getThreadViewer } from "@/src/lib/thread-viewer";
import { hasUsage, type PublicUsage } from "@/src/lib/usage";

type PersonParams = Promise<{ handle: string }>;

/** One read per visit: the tab title and the page share it. */
const getPerson = cache(
	async (handle: string): Promise<PublicPersonResult | null> => {
		try {
			return await serverFetch<PublicPersonResult>(
				`/api/community/people/${encodeURIComponent(handle)}`
			);
		} catch {
			return null;
		}
	}
);

/** The tab says whose page it is, as the heading does. */
export async function generateMetadata({
	params,
}: {
	params: PersonParams;
}): Promise<Metadata> {
	const { handle } = await params;
	const person = await getPerson(handle);
	return {
		robots: NO_INDEX,
		title: person?.profile.displayName || "Page not found",
	};
}

/** Their token usage, or null when they do not share it (the API's 404). */
async function getUsage(handle: string): Promise<PublicUsage | null> {
	try {
		return await serverFetch<PublicUsage>(
			`/api/usage/users/${encodeURIComponent(handle)}`
		);
	} catch {
		return null;
	}
}

/** Their follower and following counts, null when they could not load. */
async function getFollows(handle: string): Promise<FollowState | null> {
	try {
		return await serverFetch<FollowState>(followApiPath("person", handle));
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
	const [result, viewer, usage, follows, signedInHint] = await Promise.all([
		getPerson(handle),
		getThreadViewer(),
		getUsage(handle),
		getFollows(handle),
		hasSessionCookie(),
	]);
	if (!result) {
		notFound();
	}
	const usageSummary = usage?.summary ?? null;
	const { profile, projects, posts, replies } = result;

	const facts = [
		profile.accountType === "employer" ? "Employer" : "Builder",
		`${projects.length} ${projects.length === 1 ? "project" : "projects"}`,
		...(profile.location ? [profile.location] : []),
	];

	return (
		<NetworkLayout
			active="talent"
			rightRail={
				<div className="space-y-4">
					{profile.skills.length > 0 && (
						<section className={CARD}>
							<div className={`${CARD_TEXT} py-2.5`}>
								<h2 className={SECTION_TITLE}>Skills</h2>
								<div className="mt-2.5 flex flex-wrap gap-1.5">
									{profile.skills.map((skill) => (
										<span className={`${TAG} bg-background`} key={skill}>
											{skill}
										</span>
									))}
								</div>
							</div>
						</section>
					)}
					{profile.websiteUrl && (
						<a
							className={`${SECONDARY_ACTION} w-full justify-between`}
							href={profile.websiteUrl}
							rel="noopener noreferrer"
							target="_blank"
						>
							<span className="inline-flex items-center gap-2">
								<Globe2
									aria-hidden="true"
									className="size-4 text-foreground/45"
								/>
								Personal website
							</span>
							<ArrowUpRight aria-hidden="true" className="size-4" />
						</a>
					)}
				</div>
			}
		>
			<div>
				<header className="flex min-w-0 items-start gap-5">
					<EntryLogoTile
						className="size-16 rounded-[18px] font-display text-3xl sm:size-[72px]"
						name={profile.displayName}
					/>
					<div className="min-w-0">
						<h1 className="break-words font-display font-normal text-[44px] text-foreground leading-[0.95] tracking-[-0.01em] sm:text-[60px]">
							{profile.displayName}
						</h1>
						<p className="mt-2 text-[14px] text-foreground/45">
							@{profile.handle}
						</p>
					</div>
					<PageShare
						className="ml-auto shrink-0"
						kind="person"
						path={`/people/${encodeURIComponent(profile.handle)}`}
						studio={personShareSubject(profile)}
						title={profile.displayName}
					/>
				</header>
				<p className="mt-6 max-w-2xl text-[17px] text-foreground/75 leading-relaxed">
					{profile.headline || "Software builder"}
				</p>
				{profile.bio && (
					<p className="mt-2 max-w-2xl whitespace-pre-wrap text-[15px] text-foreground/55 leading-relaxed">
						{profile.bio}
					</p>
				)}
				<div className="mt-5 flex flex-wrap items-center gap-1.5">
					{profile.openToWork && (
						<span className={`${TAG} bg-foreground text-background`}>
							<span className="size-1.5 rounded-full bg-emerald-400" />
							Open to work
						</span>
					)}
					{facts.map((fact) => (
						<span className={TAG} key={fact}>
							{fact}
						</span>
					))}
				</div>
				<FollowBar
					className="mt-5"
					initial={follows}
					kind="person"
					signedInHint={signedInHint}
					targetKey={profile.handle}
				/>

				{hasUsage(usageSummary) && (
					<div className="mt-10">
						<UsageCard summary={usageSummary} />
					</div>
				)}

				<div className="mt-12 flex items-baseline justify-between gap-3">
					<h2 className={SECTION_TITLE}>Work by {profile.displayName}</h2>
					<Link className={QUIET_LINK} href="/projects">
						Explore all
					</Link>
				</div>
				{projects.length > 0 ? (
					<div className="mt-4 grid gap-x-5 gap-y-9 sm:grid-cols-2">
						{projects.map((project) => (
							<ProjectCard key={project.id} project={project} />
						))}
					</div>
				) : (
					<div className="mt-4">
						<EmptyState
							actionHref="/projects"
							actionLabel="See other projects"
							description="Projects they add show up here."
							icon={Sparkles}
							title="No projects yet"
						/>
					</div>
				)}

				{posts.length > 0 && (
					<section className="mt-12">
						<h2 className={SECTION_TITLE}>Build notes</h2>
						<ol className={`${RULED} mt-4 divide-y divide-border`}>
							{posts.map((post, i) => (
								<li className="flex gap-4 px-5 py-4" key={post.id}>
									<span className="w-6 shrink-0 pt-0.5 text-[13px] text-foreground/35 tabular-nums">
										{String(i + 1).padStart(2, "0")}
									</span>
									<div className="min-w-0 flex-1">
										<PostBody
											body={post.body}
											className="text-[14.5px] text-foreground/80 [&_blockquote]:bg-frame"
										/>
										<p className="mt-2 flex flex-wrap items-center gap-1.5 text-[12.5px] text-foreground/45">
											<Link
												className="hover:underline"
												href={postPath(post.id)}
											>
												<TimeAgo
													className="cursor-pointer"
													value={post.createdAt}
												/>
											</Link>
											<span aria-hidden="true">·</span>
											<span>{post.likeCount} appreciations</span>
											{(post.viewCount ?? 0) > 0 && (
												<>
													<span aria-hidden="true">·</span>
													{follows?.own ? (
														<Link
															className="tabular-nums hover:underline"
															href="/portfolio/stats"
														>
															{post.viewCount}{" "}
															{post.viewCount === 1 ? "view" : "views"}
														</Link>
													) : (
														<span className="tabular-nums">
															{post.viewCount}{" "}
															{post.viewCount === 1 ? "view" : "views"}
														</span>
													)}
												</>
											)}
											{post.replyCount > 0 && (
												<>
													<span aria-hidden="true">·</span>
													<Link
														className="hover:underline"
														href={postPath(post.id)}
													>
														{post.replyCount}{" "}
														{post.replyCount === 1 ? "reply" : "replies"}
													</Link>
												</>
											)}
										</p>
									</div>
								</li>
							))}
						</ol>
					</section>
				)}

				{replies.length > 0 && (
					<section className="mt-12">
						<h2 className={SECTION_TITLE}>Replies</h2>
						<div className="mt-4">
							<ProfileReplies replies={replies} viewer={viewer} />
						</div>
					</section>
				)}
			</div>
		</NetworkLayout>
	);
}
