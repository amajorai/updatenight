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
import { apiPatch } from "@/src/lib/api";
import { problemText } from "@/src/lib/api-error";
import { POST_PHOTOS_ENABLED } from "../post-photos/photo-flag";
import { PhotoPickerButton } from "../post-photos/photo-picker-button";
import { PhotoStrip } from "../post-photos/photo-strip";
import { usePostPhotos } from "../post-photos/use-post-photos";
import { buildEditPayload, photosChanged, photosOfPost } from "./edit-payload";
import { editedPosts } from "./edited-posts";

const PostEditor = dynamic(() => import("../post-editor"), {
	loading: () => null,
	ssr: false,
});

type EditablePost = Pick<CommunityPost, "attachments" | "body" | "id" | "tags">;

function EditForm({
	asking,
	changed,
	noun,
	onClose,
	onKeep,
	post,
}: {
	/** The viewer is leaving with changes: ask before they are lost. */
	asking: boolean;
	/** Tells the dialog whether there is anything to lose. */
	changed: RefObject<boolean>;
	noun: string;
	onClose: () => void;
	onKeep: () => void;
	post: EditablePost;
}) {
	// The post as it was when the editor opened.
	const [before] = useState(post);
	const [draft, setDraft] = useState(() => draftOf(before.body));
	const [saving, setSaving] = useState(false);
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
			const saved = await apiPatch<{ post: CommunityPost }>(
				`/api/community/posts/${post.id}`,
				buildEditPayload(draft, photos, before)
			);
			const { attachments, body, tags } = saved.post;
			editedPosts.set(post.id, { attachments, body, tags });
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
										: "text-foreground/40"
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
				initialMarkdown={before.body}
				label={`Edit your ${noun}`}
				media={
					<PhotoStrip
						onAlt={strip.setAlt}
						onMove={strip.move}
						onRemove={strip.remove}
						photos={photos}
						problem={strip.problem}
					/>
				}
				onChange={setDraft}
				onPasteFiles={POST_PHOTOS_ENABLED ? strip.add : undefined}
				onSubmit={save}
				open
				placeholder={`Edit your ${noun}`}
				tools={
					POST_PHOTOS_ENABLED ? (
						<PhotoPickerButton onPick={strip.add} />
					) : undefined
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
 * or a drawer on phones. Closing it with changes asks first.
 */
export function EditPostDialog({
	noun,
	onOpenChange,
	open,
	post,
}: {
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
					<CredenzaTitle>Edit {noun}</CredenzaTitle>
					<CredenzaDescription className="sr-only">
						Change the words and photos of your {noun}.
					</CredenzaDescription>
				</CredenzaHeader>
				<EditForm
					asking={asking}
					changed={changed}
					noun={noun}
					onClose={close}
					onKeep={() => setAsking(false)}
					post={post}
				/>
			</CredenzaContent>
		</Credenza>
	);
}
