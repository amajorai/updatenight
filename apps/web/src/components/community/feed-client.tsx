"use client";

import type { CommunityPost, ShowcaseProject } from "@updatenight/types";
import { BriefcaseBusiness, Hash, Send, UserRound } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { FormEvent } from "react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
	AVATAR,
	FIELD,
	PANEL,
	PRIMARY_ACTION,
	pillClass,
	SECTION_TITLE,
} from "@/src/components/gallery/gallery-classes";
import type { NewsStory } from "@/src/components/news/news-card";
import { apiPost } from "@/src/lib/api";
import { authClient } from "@/src/lib/auth-client";
import { mixFeed } from "@/src/lib/feed-mix";
import { commaList } from "@/src/lib/form-values";
import { EmptyState } from "./empty-state";
import { FeedNewsCard } from "./feed-news-card";
import { FeedPostCard } from "./feed-post-card";

const sortOptions = [
	{ href: "/?sort=recent", label: "Recent", value: "recent" },
	{ href: "/?sort=trending", label: "For you", value: "trending" },
] as const;

function PostComposer({ projects }: { projects: ShowcaseProject[] }) {
	const router = useRouter();
	const { data: session } = authClient.useSession();
	const [body, setBody] = useState("");
	const [tags, setTags] = useState("");
	const [projectId, setProjectId] = useState("");
	const [type, setType] = useState<"launch" | "build-update" | "discussion">(
		"build-update"
	);
	const [saving, setSaving] = useState(false);
	const [mounted, setMounted] = useState(false);
	const authenticated = mounted && Boolean(session?.user);

	useEffect(() => {
		setMounted(true);
	}, []);

	function changeType(value: string) {
		if (
			value === "launch" ||
			value === "build-update" ||
			value === "discussion"
		) {
			setType(value);
		}
	}

	async function submitPost(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!authenticated) {
			router.push(`/login?redirect=${encodeURIComponent("/")}`);
			return;
		}
		const content = body.trim();
		if (!content || saving) {
			return;
		}

		setSaving(true);
		try {
			await apiPost("/api/community/feed", {
				body: content,
				projectId: projectId || undefined,
				tags: commaList(tags),
				type,
			});
			setBody("");
			setTags("");
			setProjectId("");
			toast.success("Your update is live");
			router.refresh();
		} catch (error) {
			if (error instanceof Error && error.message.includes("409")) {
				toast.error("Set up your public builder profile before posting.");
				router.push("/portfolio");
			} else {
				toast.error(
					error instanceof Error ? error.message : "Could not post update."
				);
			}
		} finally {
			setSaving(false);
		}
	}

	return (
		<section className={PANEL}>
			<div className="flex items-center gap-3">
				<div className={`${AVATAR} size-9 bg-background text-sm`}>
					{authenticated && session?.user?.name ? (
						session.user.name.slice(0, 1).toUpperCase()
					) : (
						<UserRound aria-hidden="true" className="size-4" />
					)}
				</div>
				<div>
					<h2 className={SECTION_TITLE}>Post an update</h2>
				</div>
			</div>

			{authenticated ? (
				<form className="mt-4" onSubmit={submitPost}>
					<label className="sr-only" htmlFor="community-post">
						Write a build update
					</label>
					<textarea
						className={`${FIELD} min-h-24 w-full resize-y py-3 leading-relaxed`}
						id="community-post"
						maxLength={2000}
						onChange={(event) => setBody(event.target.value)}
						placeholder="What are you working on?"
						value={body}
					/>
					<div className="mt-3 grid gap-2 sm:grid-cols-[140px_minmax(0,1fr)_minmax(0,1fr)]">
						<label className="sr-only" htmlFor="post-type">
							Update type
						</label>
						<select
							className={`${FIELD} h-10 text-[13px] text-foreground/70`}
							id="post-type"
							onChange={(event) => changeType(event.target.value)}
							value={type}
						>
							<option value="build-update">Build update</option>
							<option value="launch">Just launched</option>
							<option value="discussion">Open discussion</option>
						</select>
						<label className="sr-only" htmlFor="post-tags">
							Tags separated by commas
						</label>
						<div className="flex h-10 min-w-0 items-center gap-2 rounded-xl border border-border bg-background px-3.5 focus-within:ring-2 focus-within:ring-ring">
							<Hash className="size-3.5 shrink-0 text-foreground/35" />
							<input
								className="min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-foreground/35"
								id="post-tags"
								maxLength={180}
								onChange={(event) => setTags(event.target.value)}
								placeholder="Tags, separated by commas"
								value={tags}
							/>
						</div>
						{projects.length > 0 && (
							<label className="sr-only" htmlFor="post-project">
								Attach a project
							</label>
						)}
						{projects.length > 0 && (
							<select
								className={`${FIELD} h-10 min-w-0 text-[13px] text-foreground/70 sm:col-span-3`}
								id="post-project"
								onChange={(event) => setProjectId(event.target.value)}
								value={projectId}
							>
								<option value="">No project attached</option>
								{projects.map((project) => (
									<option key={project.id} value={project.id}>
										{project.title}
									</option>
								))}
							</select>
						)}
					</div>
					<div className="mt-3 flex items-center justify-between gap-3">
						<p className="text-[12px] text-foreground/40 tabular-nums">
							{body.length} / 2000
						</p>
						<button
							className={PRIMARY_ACTION}
							disabled={!body.trim() || saving}
							type="submit"
						>
							<Send aria-hidden="true" className="size-3.5" />
							Post update
						</button>
					</div>
				</form>
			) : (
				<div className="mt-4 flex flex-col gap-3 rounded-xl bg-background p-4 sm:flex-row sm:items-center sm:justify-between">
					<p className="text-[14px] text-foreground/60">Sign in to post.</p>
					<Link className={PRIMARY_ACTION} href="/login?redirect=%2F">
						Sign in
					</Link>
				</div>
			)}

			{authenticated && (
				<div className="mt-3 flex justify-end text-[13px] text-foreground/50">
					<Link
						className="inline-flex items-center gap-1.5 hover:text-foreground"
						href="/portfolio"
					>
						<BriefcaseBusiness aria-hidden="true" className="size-3.5" />
						My portfolio
					</Link>
				</div>
			)}
		</section>
	);
}

export function FeedClient({
	initialPosts,
	initialSort,
	news,
	projects,
}: {
	initialPosts: CommunityPost[];
	initialSort: "recent" | "trending";
	news: NewsStory[];
	projects: ShowcaseProject[];
}) {
	const { data: session } = authClient.useSession();
	const [posts, setPosts] = useState(initialPosts);
	const [mounted, setMounted] = useState(false);

	useEffect(() => {
		setPosts(initialPosts);
	}, [initialPosts]);

	useEffect(() => {
		setMounted(true);
	}, []);

	return (
		<div className="relative mx-auto max-w-3xl">
			{/* `relative` keeps the hidden labels of the cards inside the scroll
			    area of the page; without it they add a second scrollbar. */}
			<h1 className="sr-only">Update Night</h1>
			<PostComposer projects={projects} />

			<nav aria-label="Sort the feed" className="mt-10 flex gap-1.5">
				{sortOptions.map(({ href, label, value }) => (
					<Link
						aria-current={initialSort === value ? "page" : undefined}
						className={pillClass(initialSort === value)}
						href={href}
						key={value}
					>
						{label}
					</Link>
				))}
			</nav>

			<div className="mt-5 space-y-4">
				{mixFeed(posts, news).map((item) =>
					item.kind === "post" ? (
						<FeedPostCard
							authenticated={mounted && Boolean(session?.user)}
							initialPost={item.post}
							key={item.post.id}
						/>
					) : (
						<FeedNewsCard
							key={`news-${item.story._id}`}
							priority={item.story === news[0]}
							story={item.story}
						/>
					)
				)}
				{posts.length === 0 && news.length === 0 && (
					<EmptyState
						actionHref="/portfolio"
						actionLabel="Create profile"
						description="Be the first to post."
						icon={BriefcaseBusiness}
						title="No posts yet"
					/>
				)}
			</div>
		</div>
	);
}
