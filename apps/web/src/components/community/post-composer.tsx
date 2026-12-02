"use client";

import type { CommunityPost, ShowcaseProject } from "@updatenight/types";
import { UserAvatar } from "@updatenight/ui/components/user-avatar";
import { cn } from "@updatenight/ui/lib/utils";
import { ChevronDown, X } from "lucide-react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import type { ComponentProps } from "react";
import { useState } from "react";
import { toast } from "sonner";
import { apiPost } from "@/src/lib/api";
import { hashtagsOf } from "@/src/lib/post-markdown";
import type { PostDraft } from "./post-editor";

/** The signed-in person the composer is shown to. */
export interface ComposerViewer {
	image?: string | null;
	name: string;
}

type PostType = CommunityPost["type"];

const POST_MAX_LENGTH = 2000;
/** The count only shows once the limit is in sight. */
const COUNT_FROM = POST_MAX_LENGTH * 0.8;
const PLACEHOLDER = "What are you working on?";
const EMPTY_DRAFT: PostDraft = { markdown: "", text: "" };

const POST_TYPES: { label: string; value: PostType }[] = [
	{ label: "Build update", value: "build-update" },
	{ label: "Just launched", value: "launch" },
	{ label: "Open discussion", value: "discussion" },
];

// Plate only runs in the browser and is not needed to draw the page, so it
// loads after it. Until then the card shows the same line the editor will.
const PostEditor = dynamic(() => import("./post-editor"), {
	loading: () => (
		<p className="min-h-7 py-0.5 text-[15px] text-foreground/35 leading-relaxed">
			{PLACEHOLDER}
		</p>
	),
	ssr: false,
});

/** A quiet pill that opens the list of choices of the system. */
function PillSelect({
	className,
	label,
	...props
}: ComponentProps<"select"> & { label: string }) {
	return (
		<span className={cn("relative inline-flex min-w-0", className)}>
			<select
				aria-label={label}
				className="h-8 min-w-0 max-w-full cursor-pointer appearance-none truncate rounded-full bg-background py-0 pr-7 pl-3 text-[13px] text-foreground/65 outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
				{...props}
			/>
			<ChevronDown
				aria-hidden="true"
				className="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-foreground/40"
			/>
		</span>
	);
}

function isPostType(value: string): value is PostType {
	return POST_TYPES.some((type) => type.value === value);
}

/**
 * Where a signed-in person writes a post: one soft card with their picture and
 * the words straight on it. The tools and the Post button only show while the
 * person writes. Hashtags in the text become the tags of the post.
 */
export function PostComposer({
	projects,
	viewer,
}: {
	projects: ShowcaseProject[];
	viewer: ComposerViewer;
}) {
	const router = useRouter();
	const [draft, setDraft] = useState(EMPTY_DRAFT);
	const [type, setType] = useState<PostType>("build-update");
	const [projectId, setProjectId] = useState("");
	const [saving, setSaving] = useState(false);
	// A new key gives a new, empty editor after a post or a cancel.
	const [editorKey, setEditorKey] = useState(0);

	const length = draft.markdown.length;
	const tooLong = length > POST_MAX_LENGTH;
	const canPost = length > 0 && !tooLong && !saving;

	function clear() {
		setDraft(EMPTY_DRAFT);
		setProjectId("");
		setEditorKey((key) => key + 1);
	}

	async function submit() {
		if (!canPost) {
			return;
		}
		setSaving(true);
		try {
			await apiPost("/api/community/feed", {
				body: draft.markdown,
				projectId: projectId || undefined,
				tags: hashtagsOf(draft.text),
				type,
			});
			clear();
			toast.success("Posted");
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
		<section
			aria-label="Write a post"
			className="flex gap-3 rounded-2xl bg-frame p-4 sm:gap-3.5 sm:p-5"
		>
			<UserAvatar
				className="size-10 shrink-0"
				image={viewer.image}
				name={viewer.name}
			/>
			<div className="min-w-0 flex-1 pt-1.5">
				<PostEditor
					actions={
						<>
							{length >= COUNT_FROM && (
								<span
									className={cn(
										"text-[12.5px] tabular-nums",
										tooLong ? "text-rose-600" : "text-foreground/40"
									)}
								>
									{length} / {POST_MAX_LENGTH}
								</span>
							)}
							{length > 0 && (
								// On a phone a small cross, so the kind of post and Post
								// still share one row.
								<button
									className="inline-flex size-9 items-center justify-center rounded-full text-[14px] text-foreground/55 outline-none transition-colors hover:bg-background hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring sm:w-auto sm:px-3.5 sm:hover:bg-transparent"
									onClick={clear}
									title="Cancel"
									type="button"
								>
									<X aria-hidden="true" className="size-4 sm:hidden" />
									<span className="max-sm:sr-only">Cancel</span>
								</button>
							)}
							<button
								className="inline-flex h-9 shrink-0 items-center justify-center rounded-full bg-foreground px-5 font-medium text-[14px] text-background outline-none transition-opacity hover:opacity-85 focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40"
								disabled={!canPost}
								onClick={submit}
								type="button"
							>
								Post
							</button>
						</>
					}
					extras={
						<>
							<PillSelect
								label="Kind of post"
								onChange={(event) => {
									if (isPostType(event.target.value)) {
										setType(event.target.value);
									}
								}}
								value={type}
							>
								{POST_TYPES.map(({ label, value }) => (
									<option key={value} value={value}>
										{label}
									</option>
								))}
							</PillSelect>
							{projects.length > 0 && (
								<PillSelect
									className="max-w-44"
									label="Attach a project"
									onChange={(event) => setProjectId(event.target.value)}
									value={projectId}
								>
									<option value="">No project</option>
									{projects.map((project) => (
										<option key={project.id} value={project.id}>
											{project.title}
										</option>
									))}
								</PillSelect>
							)}
						</>
					}
					key={editorKey}
					label="Write a post"
					onChange={setDraft}
					onSubmit={submit}
					open={length > 0}
					placeholder={PLACEHOLDER}
				/>
			</div>
		</section>
	);
}
