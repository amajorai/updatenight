"use client";

import type { CommunityPost, ShowcaseProject } from "@updatenight/types";
import { Button } from "@updatenight/ui/components/button";
import { BriefcaseBusiness, Hash, Send, UserRound } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { FormEvent } from "react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { apiPost } from "@/src/lib/api";
import { authClient } from "@/src/lib/auth-client";
import { EmptyState } from "./empty-state";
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
				tags: tags
					.split(",")
					.map((tag) => tag.trim())
					.filter(Boolean),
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
		<section className="rounded-2xl border border-border/70 bg-card p-4 sm:p-5">
			<div className="flex items-center gap-3">
				<div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-foreground/7 font-semibold text-foreground/60 text-sm">
					{authenticated && session?.user?.name ? (
						session.user.name.slice(0, 1).toUpperCase()
					) : (
						<UserRound aria-hidden="true" className="size-4" />
					)}
				</div>
				<div>
					<h2 className="font-semibold text-sm">Post an update</h2>
				</div>
			</div>

			{authenticated ? (
				<form className="mt-4" onSubmit={submitPost}>
					<label className="sr-only" htmlFor="community-post">
						Write a build update
					</label>
					<textarea
						className="min-h-24 w-full resize-y rounded-xl border border-border bg-background px-3.5 py-3 text-sm leading-relaxed outline-none placeholder:text-foreground/35 focus-visible:ring-2 focus-visible:ring-ring"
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
							className="h-10 rounded-lg border border-border bg-background px-3 text-foreground/70 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
						<div className="flex h-10 min-w-0 items-center gap-2 rounded-lg border border-border bg-background px-3">
							<Hash className="size-3.5 shrink-0 text-foreground/35" />
							<input
								className="min-w-0 flex-1 bg-transparent text-xs outline-none placeholder:text-foreground/35"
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
								className="h-10 min-w-0 rounded-lg border border-border bg-background px-3 text-foreground/70 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring sm:col-span-3"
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
						<p className="text-[10px] text-foreground/35">
							{body.length} / 2000
						</p>
						<Button disabled={!body.trim() || saving} size="sm" type="submit">
							<Send className="size-3.5" />
							Post update
						</Button>
					</div>
				</form>
			) : (
				<div className="mt-4 flex flex-col gap-3 rounded-xl bg-foreground/[0.035] p-4 sm:flex-row sm:items-center sm:justify-between">
					<p className="text-foreground/60 text-sm">Sign in to post.</p>
					<Link
						className="inline-flex shrink-0 items-center justify-center rounded-full bg-foreground px-4 py-2 font-semibold text-background text-xs hover:opacity-80"
						href="/login?redirect=%2F"
					>
						Sign in
					</Link>
				</div>
			)}

			{authenticated && (
				<div className="mt-3 flex justify-end border-border/60 border-t pt-3 text-[10px] text-foreground/45">
					<Link
						className="inline-flex items-center gap-1 hover:text-foreground"
						href="/portfolio"
					>
						<BriefcaseBusiness className="size-3.5" />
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
	projects,
}: {
	initialPosts: CommunityPost[];
	initialSort: "recent" | "trending";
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
		<div className="mx-auto max-w-3xl">
			<h1 className="sr-only">Explore</h1>
			<PostComposer projects={projects} />

			<div className="mt-7 flex items-center justify-between border-border/70 border-b">
				<div className="flex items-center gap-5">
					{sortOptions.map(({ href, label, value }) => (
						<Link
							aria-current={initialSort === value ? "page" : undefined}
							className={
								initialSort === value
									? "relative pb-3 font-semibold text-foreground text-sm after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:rounded-full after:bg-foreground"
									: "pb-3 font-semibold text-foreground/40 text-sm transition-colors hover:text-foreground/70"
							}
							href={href}
							key={value}
						>
							{label}
						</Link>
					))}
				</div>
			</div>

			<div className="mt-4 space-y-4">
				{posts.map((post) => (
					<FeedPostCard
						authenticated={mounted && Boolean(session?.user)}
						initialPost={post}
						key={post.id}
					/>
				))}
				{posts.length === 0 && (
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
