import type {
	CommunityPost,
	FollowState,
	PublicPersonResult,
} from "@updatenight/types";
import type { TodoListResult } from "@updatenight/types/todos";
import { UserAvatar } from "@updatenight/ui/components/user-avatar";
import { cn } from "@updatenight/ui/lib/utils";
import { ArrowUpRight, Globe2, Lock, Sparkles } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";
import { cache } from "react";
import { EmptyState } from "@/src/components/community/empty-state";
import { CARD, CARD_TEXT } from "@/src/components/community/home-rail-parts";
import {
	AddProjectTile,
	EditProfileButton,
	ImportProfileButton,
	MakePublicButton,
} from "@/src/components/community/person/person-actions";
import { PersonPosts } from "@/src/components/community/person/person-posts";
import { PersonSheets } from "@/src/components/community/person/person-sheets";
import { PersonStreak } from "@/src/components/community/person/person-streak";
import { PersonTabs } from "@/src/components/community/person/person-tabs";
import { ProjectCard } from "@/src/components/community/project-card";
import { ProfileReplies } from "@/src/components/community/thread/profile-replies";
import type { ThreadViewer } from "@/src/components/community/thread/thread-post";
import { TodoList } from "@/src/components/community/todos/todo-list";
import { FollowBar } from "@/src/components/follows/follow-bar";
import {
	pillClass,
	SECONDARY_ACTION,
	SECTION_TITLE,
	TAG,
} from "@/src/components/gallery/gallery-classes";
import { ProfileVisitTracker } from "@/src/components/insights/profile-visit-tracker";
import { JobMatchesTag } from "@/src/components/jobs/job-matches-tag";
import { MessageButton } from "@/src/components/messages/message-button";
import { NetworkLayout } from "@/src/components/network-layout";
import { PageShare } from "@/src/components/share/page-share";
import { UsageCard } from "@/src/components/usage/usage-card";
import { isNotFoundError } from "@/src/lib/api-error";
import { ARTICLE_DRAFTS_PATH, NEW_ARTICLE_PATH } from "@/src/lib/articles";
import { getServerSession } from "@/src/lib/auth-server";
import { followApiPath } from "@/src/lib/follows";
import { areMessagesOn } from "@/src/lib/messages-server";
import { getOwnProfile } from "@/src/lib/own-profile";
import {
	OWN_DRAFT_HANDLE,
	type PersonTab,
	personPagePath,
	personSheetOf,
	personTabOf,
	suggestHandle,
} from "@/src/lib/person-page";
import { personMetadata } from "@/src/lib/seo/person-metadata";
import { serverFetch } from "@/src/lib/server-api";
import { personShareSubject } from "@/src/lib/share/subjects";
import { hasSessionCookie } from "@/src/lib/shell-viewer";
import { NO_INDEX } from "@/src/lib/site";
import { getThreadViewer } from "@/src/lib/thread-viewer";
import { hasUsage, type PublicUsage } from "@/src/lib/usage";
import { isUsageSyncOn } from "@/src/lib/usage-server";

type PersonParams = Promise<{ handle: string }>;
type PersonSearch = Promise<Record<string, string | string[] | undefined>>;

// One read per visit: the tab title and the page share it. Null only when there
// is no such person; any other failure shows the error screen.
const getPerson = cache(
	async (handle: string): Promise<PublicPersonResult | null> => {
		try {
			return await serverFetch<PublicPersonResult>(
				`/api/community/people/${encodeURIComponent(handle)}`
			);
		} catch (error) {
			if (isNotFoundError(error)) {
				return null;
			}
			throw error;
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
	if (handle === OWN_DRAFT_HANDLE) {
		return { robots: NO_INDEX, title: "Your page" };
	}
	const person = await getPerson(handle);
	return person
		? personMetadata(person.profile)
		: { robots: NO_INDEX, title: "Page not found" };
}

/**
 * Their token usage, or null when they do not share it (the API's 404) or
 * usage sync is switched off.
 */
async function getUsage(handle: string): Promise<PublicUsage | null> {
	if (!isUsageSyncOn()) {
		return null;
	}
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

/** Their public todos, null when they could not load. */
async function getTodos(handle: string): Promise<TodoListResult | null> {
	try {
		return await serverFetch<TodoListResult>(
			`/api/todos/people/${encodeURIComponent(handle)}`
		);
	} catch {
		return null;
	}
}

/** The quiet mark of a page only its owner can see. */
function OnlyYouTag() {
	return (
		<span className={TAG}>
			<Lock aria-hidden="true" className="size-3" />
			Only you can see this
		</span>
	);
}

/** The picture, name and handle at the top of a person's page. */
function PersonHeader({
	action,
	handle,
	image,
	name,
}: {
	action?: ReactNode;
	handle: string | null;
	image: string | null;
	name: string;
}) {
	return (
		<header className="flex min-w-0 items-start gap-5">
			<UserAvatar
				className="size-16 shrink-0 rounded-[18px] sm:size-[72px]"
				image={image}
				name={name}
			/>
			<div className="min-w-0">
				<h1 className="break-words font-display font-normal text-[44px] text-foreground leading-[0.95] tracking-[-0.01em] sm:text-[60px]">
					{name}
				</h1>
				{handle && (
					<p className="mt-2 text-[14px] text-foreground/60">@{handle}</p>
				)}
			</div>
			{action}
		</header>
	);
}

/**
 * Your own page before you have a profile: your picture and name, and the
 * Edit sheet to make one, with a handle filled in.
 */
async function DraftPage({ search }: { search: Awaited<PersonSearch> }) {
	const session = await getServerSession();
	if (!session) {
		redirect(`/login?redirect=${encodeURIComponent("/people/me")}`);
	}
	const own = await getOwnProfile();
	if (own) {
		redirect(
			personPagePath(own.handle, {
				sheet: personSheetOf(search.sheet),
				tab: personTabOf(search.tab),
			})
		);
	}
	const name = session.user.name || "Builder";
	return (
		<NetworkLayout active="talent">
			<PersonHeader
				handle={null}
				image={session.user.image ?? null}
				name={name}
			/>
			<div className="mt-5 flex flex-wrap items-center gap-2">
				<OnlyYouTag />
			</div>
			<p className="mt-6 max-w-2xl text-[17px] text-foreground/75 leading-relaxed">
				Make your profile to show your projects, posts, articles, todos and
				replies here.
			</p>
			<div className="mt-5 flex flex-wrap gap-2">
				<EditProfileButton />
				<ImportProfileButton />
			</div>
			<PersonSheets
				defaultHandle={suggestHandle(session.user.username || name)}
				defaultName={name}
				profile={null}
			/>
		</NetworkLayout>
	);
}

/** Whether the profile has anything for the right rail. */
function hasPersonRail(profile: PublicPersonResult["profile"]): boolean {
	return profile.skills.length > 0 || Boolean(profile.websiteUrl);
}

/** Skills and the personal website, in the right rail. */
function PersonRail({ profile }: { profile: PublicPersonResult["profile"] }) {
	return (
		<div className="space-y-4">
			{profile.skills.length > 0 && (
				<section className={CARD}>
					<div className={`${CARD_TEXT} py-2.5`}>
						<h2 className={SECTION_TITLE}>Skills</h2>
						<div className="mt-2.5 flex flex-wrap gap-1.5">
							{profile.skills.map((skill) => (
								<span className={cn(TAG, "bg-background")} key={skill}>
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
						<Globe2 aria-hidden="true" className="size-4 text-foreground/45" />
						Personal website
					</span>
					<ArrowUpRight aria-hidden="true" className="size-4" />
				</a>
			)}
		</div>
	);
}

/** Open to work, the kind of account and the place, under the name. */
function PersonTags({
	own,
	profile,
}: {
	own: boolean;
	profile: PublicPersonResult["profile"];
}) {
	const facts = [
		profile.accountType === "employer" ? "Employer" : "Builder",
		...(profile.location ? [profile.location] : []),
	];
	return (
		<div className="mt-5 flex flex-wrap items-center gap-1.5">
			{own && !profile.isPublic && <OnlyYouTag />}
			{profile.openToWork && (
				<span className={cn(TAG, "bg-foreground text-background")}>
					<span className="size-1.5 rounded-full bg-emerald-400" />
					Open to work
				</span>
			)}
			{own && profile.openToWork && <JobMatchesTag />}
			{facts.map((fact) => (
				<span className={TAG} key={fact}>
					{fact}
				</span>
			))}
		</div>
	);
}

/** The short line of a tab with nothing in it yet. */
function EmptyNote({ children }: { children: ReactNode }) {
	return (
		<p className="rounded-2xl bg-frame px-5 py-10 text-center text-[14px] text-foreground/60">
			{children}
		</p>
	);
}

/** Their articles, with the way to write one for the owner. */
function ArticlesPanel({
	articles,
	own,
}: {
	articles: CommunityPost[];
	own: boolean;
}) {
	return (
		<>
			{own && (
				<div className="mb-4 flex flex-wrap gap-2">
					<Link className={pillClass(false)} href={NEW_ARTICLE_PATH}>
						Write an article
					</Link>
					<Link className={pillClass(false)} href={ARTICLE_DRAFTS_PATH}>
						Your drafts
					</Link>
				</div>
			)}
			{articles.length > 0 ? (
				<PersonPosts posts={articles} />
			) : (
				<EmptyNote>No articles yet.</EmptyNote>
			)}
		</>
	);
}

/** What each tab shows: projects (with Add project for the owner), posts, articles, todos, replies. */
function personPanels(
	{ articles = [], own, posts, profile, projects, replies }: PublicPersonResult,
	viewer: ThreadViewer | null,
	todos: TodoListResult | null
): Record<PersonTab, ReactNode> {
	let projectsPanel: ReactNode = (
		<EmptyState
			actionHref="/projects"
			actionLabel="See other projects"
			description="Projects they add show up here."
			icon={Sparkles}
			title="No projects yet"
		/>
	);
	if (own || projects.length > 0) {
		projectsPanel = (
			<div className="grid grid-cols-1 gap-x-5 gap-y-9 sm:grid-cols-2">
				{own && <AddProjectTile />}
				{projects.map((project) => (
					<ProjectCard key={project.id} project={project} />
				))}
			</div>
		);
	}
	return {
		articles: <ArticlesPanel articles={articles} own={own} />,
		projects: projectsPanel,
		posts:
			posts.length > 0 ? (
				<PersonPosts posts={posts} />
			) : (
				<EmptyNote>No posts yet.</EmptyNote>
			),
		replies:
			replies.length > 0 ? (
				<ProfileReplies replies={replies} viewer={viewer} />
			) : (
				<EmptyNote>No replies yet.</EmptyNote>
			),
		todos: <TodoList handle={profile.handle} initial={todos} />,
	};
}

export default async function PersonPage({
	params,
	searchParams,
}: {
	params: PersonParams;
	searchParams: PersonSearch;
}) {
	const { handle } = await params;
	if (handle === OWN_DRAFT_HANDLE) {
		return <DraftPage search={await searchParams} />;
	}
	// Asked with the reads below, not after them.
	const messagesAsked = areMessagesOn();
	const [result, viewer, usage, follows, signedInHint, todos] =
		await Promise.all([
			getPerson(handle),
			getThreadViewer(),
			getUsage(handle),
			getFollows(handle),
			hasSessionCookie(),
			getTodos(handle),
		]);
	if (!result) {
		notFound();
	}
	const messagesOn = await messagesAsked;
	const usageSummary = usage?.summary ?? null;
	const { counts, image, own, profile, streak } = result;
	const hidden = !profile.isPublic;
	const todoCount = todos ? todos.counts.open + todos.counts.done : 0;

	return (
		<NetworkLayout
			active="talent"
			rightRail={
				hasPersonRail(profile) ? <PersonRail profile={profile} /> : undefined
			}
		>
			<PersonHeader
				handle={profile.handle}
				image={image}
				name={profile.displayName}
			/>
			<p className="mt-6 max-w-2xl text-[17px] text-foreground/75 leading-relaxed">
				{profile.headline || "Software builder"}
			</p>
			{profile.bio && (
				<p className="mt-2 max-w-2xl whitespace-pre-wrap text-[15px] text-foreground/60 leading-relaxed">
					{profile.bio}
				</p>
			)}
			<PersonTags own={own} profile={profile} />
			{/* Edit profile where a visitor has Follow, then Stats and Share. */}
			<div className="mt-5 flex flex-wrap items-center gap-2">
				{own && <EditProfileButton />}
				{own && hidden && <MakePublicButton profile={profile} />}
				{own && !hidden && result.projects.length > 0 && (
					<Link className={SECONDARY_ACTION} href="/launches/new">
						Schedule a launch
					</Link>
				)}
				<FollowBar
					initial={follows}
					kind="person"
					signedInHint={signedInHint}
					targetKey={profile.handle}
				/>
				{messagesOn && !(own || hidden) && (
					<MessageButton
						handle={profile.handle}
						name={profile.displayName}
						signedInHint={signedInHint}
					/>
				)}
				{!hidden && (
					<PageShare
						kind="person"
						path={`/people/${encodeURIComponent(profile.handle)}`}
						studio={personShareSubject(profile)}
						title={profile.displayName}
					/>
				)}
			</div>

			<PersonStreak own={own} streak={streak} />

			{hasUsage(usageSummary) && (
				<div className="mt-10">
					<UsageCard summary={usageSummary} />
				</div>
			)}

			<PersonTabs
				counts={{
					...counts,
					articles: counts.articles ?? 0,
					todos: todoCount,
				}}
				panels={personPanels(result, viewer, todos)}
			/>

			{own && (
				<PersonSheets
					defaultHandle={profile.handle}
					defaultName={profile.displayName}
					profile={profile}
				/>
			)}
			<ProfileVisitTracker
				handle={profile.handle}
				hidden={hidden}
				own={own}
				websiteUrl={profile.websiteUrl}
			/>
		</NetworkLayout>
	);
}
