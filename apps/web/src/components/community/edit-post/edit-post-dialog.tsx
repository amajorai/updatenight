"use client";

import type { CommunityPost } from "@updatenight/types";
import { Button } from "@updatenight/ui/components/button";
import {
	Credenza,
	CredenzaContent,
	CredenzaDescription,
	CredenzaHeader,
	CredenzaTitle,
} from "@updatenight/ui/components/credenza";
import { cn } from "@updatenight/ui/lib/utils";
import dynamic from "next/dynamic";
import { type RefObject, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
	COUNT_FROM,
	draftOf,
	POST_MAX_LENGTH,
} from "@/src/components/composer/use-compose-form";
import { PostEmojiButton } from "@/src/components/emoji/post-emoji-button";
import { apiPatch } from "@/src/lib/api";
import { problemText } from "@/src/lib/api-error";
import { staffActions } from "../post-history/history-data";
import { POST_PHOTOS_ENABLED } from "../post-photos/photo-flag";
import { PhotoPickerButton } from "../post-photos/photo-picker-button";
import { PhotoStrip } from "../post-photos/photo-strip";
import { usePostPhotos } from "../post-photos/use-post-photos";
import { buildEditPayload, photosChanged, photosOfPost } from "./edit-payload";
import { rememberEdit } from "./edited-posts";

const PostEditor = dynamic(() => import("../post-editor"), {
	loading: () => null,
	ssr: false,
});

type EditablePost = Pick<CommunityPost, "attachments" | "body" | "id" | "tags">;

/** Saves the edit: the author's own, or one of a moderator (words only). */
async function saveEdit(
	postId: string,
	edit: ReturnType<typeof buildEditPayload>,
	moderator: boolean
): Promise<CommunityPost> {
	if (!moderator) {
		const { post } = await apiPatch<{ post: CommunityPost }>(
			`/api/community/posts/${postId}`,
			edit
		);
		return post;
	}
	const { body, tags } = edit;
	const answer = await staffActions.moderatePostAction(postId, { body, tags });
	if (!(answer.ok && answer.post)) {
		throw new Error(answer.error ?? "Could not save the changes.");
	}
	return answer.post;
}

function EditForm({
	asking,
	changed,
	moderator,
	noun,
	onClose,
	onKeep,
	post,
}: {
	/** The viewer is leaving with changes: ask before they are lost. */
	asking: boolean;
	/** Tells the dialog whether there is anything to lose. */
	changed: RefObject<boolean>;
	moderator: boolean;
	noun: string;
	onClose: () => void;
	onKeep: () => void;
	post: EditablePost;
}) {
	// The post as it was when the editor opened.
	const [before] = useState(post);
	const [draft, setDraft] = useState(() => draftOf(before.body));
	const [saving, setSaving] = useState(false);
	// The emoji picker is open: the row it was opened from stays.
	const [held, setHeld] = useState(false);
	const strip = usePostPhotos();
	const { photos, restore } = strip;
	const [filled, setFilled] = useState(false);
	useEffect(() => {
		restore(photosOfPost(before), false);
		setFilled(true);
	}, [before, restore]);

	const length = draft.markdown.length;
	const dirty =
		draft.markdown !== before.body || (filled && photosChanged(photos, before));
	changed.current = dirty;
	const canSave =
		filled &&
		dirty &&
		!saving &&
		!strip.busy &&
		!strip.failed &&
		draft.markdown.trim().length > 0 &&
		length <= POST_MAX_LENGTH;

	async function save() {
		if (!canSave) {
			return;
		}
		setSaving(true);
		try {
			rememberEdit(
				await saveEdit(
					post.id,
					buildEditPayload(draft, photos, before),
					moderator
				)
			);
			toast.success(noun === "reply" ? "Reply updated" : "Post updated");
			strip.reset(false);
			onClose();
		} catch (error) {
			toast.error(problemText(error, `Could not save the ${noun}. Try again.`));
			setSaving(false);
		}
	}

	function discard() {
		// Only photos added just now go; the ones of the post stay with it.
		strip.reset(true);
		onClose();
	}

	const canAddPhotos = POST_PHOTOS_ENABLED && !moderator;
	const label = moderator ? `Edit this ${noun}` : `Edit your ${noun}`;

	return (
		<>
			<PostEditor
				actions={
					<>
						{length >= COUNT_FROM && (
							<span
								className={cn(
									"text-[12.5px] tabular-nums",
									length > POST_MAX_LENGTH
										? "text-destructive"
										: "text-foreground/60"
								)}
							>
								{length} / {POST_MAX_LENGTH}
							</span>
						)}
						<Button disabled={!canSave} onClick={save} type="button">
							Save
						</Button>
					</>
				}
				autoFocus
				bodyClassName="max-h-[45svh] overflow-y-auto overscroll-contain"
				held={held}
				initialMarkdown={before.body}
				label={label}
				media={
					moderator ? undefined : (
						<PhotoStrip
							onAlt={strip.setAlt}
							onMove={strip.move}
							onRemove={strip.remove}
							photos={photos}
							problem={strip.problem}
						/>
					)
				}
				onChange={setDraft}
				onPasteFiles={canAddPhotos ? strip.add : undefined}
				onSubmit={save}
				open
				placeholder={label}
				tools={
					<>
						{canAddPhotos && <PhotoPickerButton onPick={strip.add} />}
						<PostEmojiButton onHeldChange={setHeld} />
					</>
				}
			/>
			{asking && (
				<div
					className="flex flex-wrap items-center justify-end gap-2"
					role="alert"
				>
					<p className="mr-auto text-[14px] text-foreground/70">
						Discard your changes?
					</p>
					<Button onClick={onKeep} type="button" variant="ghost">
						Keep editing
					</Button>
					<Button onClick={discard} type="button" variant="destructive">
						Discard
					</Button>
				</div>
			)}
		</>
	);
}

/**
 * Changes the words and photos of the viewer's own post or reply: a dialog,
 * or a drawer on phones. Closing it with changes asks first. A moderator uses
 * it for the words of somebody else's.
 */
export function EditPostDialog({
	moderator = false,
	noun,
	onOpenChange,
	open,
	post,
}: {
	/** The viewer is a moderator and did not write it. */
	moderator?: boolean;
	noun: "post" | "reply";
	onOpenChange: (open: boolean) => void;
	open: boolean;
	post: EditablePost;
}) {
	const [asking, setAsking] = useState(false);
	const changed = useRef(false);

	function close() {
		changed.current = false;
		setAsking(false);
		onOpenChange(false);
	}

	return (
		<Credenza
			onOpenChange={(next) => {
				if (next) {
					onOpenChange(true);
				} else if (changed.current) {
					setAsking(true);
				} else {
					close();
				}
			}}
			open={open}
		>
			<CredenzaContent className="gap-4 sm:max-w-xl">
				<CredenzaHeader>
					<CredenzaTitle>
						{moderator ? "Edit as moderator" : `Edit ${noun}`}
					</CredenzaTitle>
					<CredenzaDescription className={moderator ? undefined : "sr-only"}>
						{moderator
							? "Everyone sees that a moderator edited it. Only moderators can see the text before."
							: `Change the words and photos of your ${noun}.`}
					</CredenzaDescription>
				</CredenzaHeader>
				<EditForm
					asking={asking}
					changed={changed}
					moderator={moderator}
					noun={noun}
					onClose={close}
					onKeep={() => setAsking(false)}
					post={post}
				/>
			</CredenzaContent>
		</Credenza>
	);
}
