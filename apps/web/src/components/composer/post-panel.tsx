"use client";

import type { CommunityPostType, ShowcaseProject } from "@updatenight/types";
import { UserAvatar } from "@updatenight/ui/components/user-avatar";
import { cn } from "@updatenight/ui/lib/utils";
import { X } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import type { DragEvent, KeyboardEvent } from "react";
import { useState } from "react";
import { PostEmojiButton } from "@/src/components/emoji/post-emoji-button";
import { POST_PHOTOS_ENABLED } from "../community/post-photos/photo-flag";
import { PhotoPickerButton } from "../community/post-photos/photo-picker-button";
import { carriesFiles, filesOf } from "../community/post-photos/photo-rules";
import { PhotoStrip } from "../community/post-photos/photo-strip";
import { ReactionSwitch } from "../community/reactions/reaction-switch";
import { showCursor } from "./composer-cursor";
import type { ComposerViewer } from "./composer-model";
import { CrossPostPicker } from "./cross-post-picker";
import { QUIET_BUTTON, ReplyChip, SOLID_BUTTON } from "./dock-parts";
import { modePanelId } from "./mode-row";
import { PillSelect } from "./pill-select";
import {
	COUNT_FROM,
	type ComposeForm,
	POST_MAX_LENGTH,
} from "./use-compose-form";

const PostEditor = dynamic(() => import("../community/post-editor"), {
	loading: () => null,
	ssr: false,
});

export type PostType = CommunityPostType;

const POST_TYPES: { label: string; value: PostType }[] = [
	{ label: "Build update", value: "build-update" },
	{ label: "Just launched", value: "launch" },
	{ label: "Open discussion", value: "discussion" },
];
/** The choice of no project; a list choice cannot be empty. */
const NO_PROJECT = "none";

export function isPostType(value: string): value is PostType {
	return POST_TYPES.some((type) => type.value === value);
}

/** What a kind of post is called. */
export function postTypeLabel(value: PostType): string {
	return POST_TYPES.find((type) => type.value === value)?.label ?? "Post";
}

/** A new post's choices: its kind, its project and whether it takes reactions. */
export interface PostChoices {
	allowReactions: boolean;
	projectId: string;
	projects: ShowcaseProject[];
	setAllowReactions: (allow: boolean) => void;
	setProjectId: (id: string) => void;
	setType: (type: PostType) => void;
	type: PostType;
}

/** A visitor's Post or Reply tab: the prompt and Sign up. */
export function SignUpPanel({
	listId,
	onSignUp,
	prompt,
	signUpHref,
}: {
	listId: string;
	/** Keeps what the visitor wants to write, for after the sign-up. */
	onSignUp: () => void;
	prompt: string;
	signUpHref: string;
}) {
	return (
		<div
			aria-labelledby={`${modePanelId(listId, "post")}-tab`}
			className="flex items-center gap-3 pl-1"
			id={modePanelId(listId, "post")}
			role="tabpanel"
		>
			<p className="min-w-0 flex-1 text-[15px] text-foreground/60">{prompt}</p>
			<Link className={SOLID_BUTTON} href={signUpHref} onClick={onSignUp}>
				Sign up
			</Link>
		</div>
	);
}

/**
 * The Post or Reply tab of the open dock: the "Replying to" chip, the editor
 * that scrolls inside the dock, the kind of post and project for a new post,
 * and Cancel with Post or Reply. Photos come from the button, a paste or a
 * drop, while POST_PHOTOS_ENABLED is on.
 */
export function PostPanel({
	chip,
	choices,
	expanded,
	form,
	listId,
	onCancel,
	onClearChip,
	onHeldChange,
	onKeyDown,
	onSend,
	prompt,
	viewer,
	held,
}: {
	chip: { handle: string; removable: boolean } | null;
	/** Null for a reply, which has no kind or project. */
	choices: PostChoices | null;
	/** In the dialog, not in the dock. */
	expanded: boolean;
	form: ComposeForm;
	held: boolean;
	listId: string;
	onCancel: () => void;
	onClearChip: () => void;
	onHeldChange: (choice: string) => (held: boolean) => void;
	onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
	onSend: () => void;
	prompt: string;
	viewer: ComposerViewer;
}) {
	const [dropping, setDropping] = useState(false);
	const photos = form.photos;

	function dragOver(event: DragEvent<HTMLElement>) {
		if (!carriesFiles(event.dataTransfer)) {
			return;
		}
		event.preventDefault();
		event.dataTransfer.dropEffect = "copy";
		setDropping(true);
	}

	function dragLeave(event: DragEvent<HTMLElement>) {
		const to = event.relatedTarget;
		if (!(to instanceof Node && event.currentTarget.contains(to))) {
			setDropping(false);
		}
	}

	// Caught on the way down, before the editor would put the file in the text.
	function drop(event: DragEvent<HTMLElement>) {
		if (!carriesFiles(event.dataTransfer)) {
			return;
		}
		event.preventDefault();
		event.stopPropagation();
		setDropping(false);
		photos.add(filesOf(event.dataTransfer));
	}

	// A list keeps its place on the page once it was open, and that place would
	// be under a dialog that came later. So the dialog gets lists of its own.
	const stands = expanded ? "dialog" : "dock";
	const extras = choices ? (
		<>
			<PillSelect
				choices={POST_TYPES}
				key={`type-${stands}`}
				label="Kind of post"
				onHeldChange={onHeldChange("type")}
				onValueChange={(value) => {
					if (isPostType(value)) {
						choices.setType(value);
					}
				}}
				value={choices.type}
			/>
			{choices.projects.length > 0 && (
				<PillSelect
					choices={[
						{ label: "No project", value: NO_PROJECT },
						...choices.projects.map((project) => ({
							label: project.title,
							value: project.id,
						})),
					]}
					className="max-w-44"
					key={`project-${stands}`}
					label="Attach a project"
					onHeldChange={onHeldChange("project")}
					onValueChange={(value) =>
						choices.setProjectId(value === NO_PROJECT ? "" : value)
					}
					value={choices.projectId || NO_PROJECT}
				/>
			)}
			<ReactionSwitch
				on={choices.allowReactions}
				onChange={choices.setAllowReactions}
			/>
			<CrossPostPicker onHeldChange={onHeldChange("cross-post")} />
		</>
	) : undefined;

	return (
		// biome-ignore lint/a11y/noNoninteractiveElementInteractions: dropping files is a shortcut; the Add photos button does the same from the keyboard
		<div
			aria-labelledby={`${modePanelId(listId, "post")}-tab`}
			className={cn(
				"flex min-h-0 flex-1 flex-col gap-2 rounded-2xl",
				dropping && "ring-2 ring-foreground/25"
			)}
			id={modePanelId(listId, "post")}
			onDragLeave={POST_PHOTOS_ENABLED ? dragLeave : undefined}
			onDragOver={POST_PHOTOS_ENABLED ? dragOver : undefined}
			onDropCapture={POST_PHOTOS_ENABLED ? drop : undefined}
			role="tabpanel"
		>
			{chip && (
				<ReplyChip
					handle={chip.handle}
					onClear={onClearChip}
					removable={chip.removable}
				/>
			)}
			<div className="flex min-h-0 flex-1 gap-3">
				<UserAvatar
					className="size-8 shrink-0"
					image={viewer.image}
					name={viewer.name}
				/>
				<div className="flex min-h-0 min-w-0 flex-1 flex-col pt-0.5">
					<PostEditor
						actions={
							<>
								{form.length >= COUNT_FROM && (
									<span
										className={cn(
											"text-[12.5px] tabular-nums",
											form.tooLong ? "text-destructive" : "text-foreground/60"
										)}
									>
										{form.length} / {POST_MAX_LENGTH}
									</span>
								)}
								<button
									className={QUIET_BUTTON}
									disabled={form.saving}
									onClick={onCancel}
									onMouseDown={(event) => event.preventDefault()}
									title="Cancel"
									type="button"
								>
									<X aria-hidden="true" className="size-4 sm:hidden" />
									<span className="max-sm:sr-only">Cancel</span>
								</button>
								<button
									className={SOLID_BUTTON}
									disabled={!form.canSend}
									onClick={onSend}
									type="button"
								>
									{choices ? "Post" : "Reply"}
								</button>
							</>
						}
						autoFocus
						bodyClassName="min-h-0 flex-1 overflow-y-auto overscroll-contain"
						className="flex min-h-0 flex-1 flex-col"
						extras={extras}
						held={held}
						initialMarkdown={form.draft.markdown}
						key={form.editorKey}
						label={prompt}
						media={
							<PhotoStrip
								onAlt={photos.setAlt}
								onMove={photos.move}
								onRemove={photos.remove}
								photos={photos.photos}
								problem={photos.problem}
							/>
						}
						onChange={form.setDraft}
						onKeyDown={onKeyDown}
						onPasteFiles={POST_PHOTOS_ENABLED ? photos.add : undefined}
						onSubmit={onSend}
						onTyped={showCursor}
						open
						placeholder={prompt}
						tools={
							<>
								{POST_PHOTOS_ENABLED && (
									<PhotoPickerButton onPick={photos.add} />
								)}
								<PostEmojiButton onHeldChange={onHeldChange("emoji")} />
							</>
						}
					/>
				</div>
			</div>
		</div>
	);
}
