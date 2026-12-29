"use client";

import {
	DropDrawer,
	DropDrawerContent,
	DropDrawerItem,
	DropDrawerSeparator,
	DropDrawerTrigger,
} from "@updatenight/ui/components/drop-drawer";
import { cn } from "@updatenight/ui/lib/utils";
import {
	Eye,
	FileText,
	MoreHorizontal,
	Pencil,
	Save,
	SquareArrowOutUpRight,
	Trash2,
} from "lucide-react";
import Link from "next/link";
import { BackButton } from "@/src/components/back-button";
import { CARD_MENU_TRIGGER } from "@/src/components/card-feedback/card-feedback";
import {
	PRIMARY_ACTION,
	pillClass,
} from "@/src/components/gallery/gallery-classes";
import { ARTICLE_DRAFTS_PATH, articlePath } from "@/src/lib/articles";
import type { SaveState } from "./use-article-draft";

const STATE_WORDS: Record<SaveState, string> = {
	changed: "Not saved yet",
	failed: "Not saved",
	idle: "",
	saved: "Draft saved",
	saving: "Saving",
};

/** The top of the editor: where the words are kept, preview and publish. */
export function ArticleEditorBar({
	busy,
	hasDraft,
	id,
	onDiscard,
	onPreview,
	onPublish,
	onSave,
	preview,
	published,
	state,
}: {
	busy: boolean;
	hasDraft: boolean;
	id: string;
	onDiscard: () => void;
	onPreview: (on: boolean) => void;
	onPublish: () => void;
	onSave: () => void;
	preview: boolean;
	published: boolean;
	state: SaveState;
}) {
	const PreviewIcon = preview ? Pencil : Eye;
	const canSave = state === "changed" || state === "failed";
	return (
		<div className="mb-5 flex items-center gap-2">
			<BackButton fallback={ARTICLE_DRAFTS_PATH} />
			<div className="min-w-0 flex-1">
				<h1 className="truncate font-semibold text-[17px] text-foreground leading-tight">
					{published ? "Edit article" : "Write an article"}
				</h1>
				<p
					aria-live="polite"
					className={cn(
						"truncate text-[12.5px]",
						state === "failed" ? "text-destructive" : "text-foreground/45"
					)}
				>
					{STATE_WORDS[state]}
				</p>
			</div>
			<DropDrawer>
				<DropDrawerTrigger
					aria-label="More for this article"
					className={cn(CARD_MENU_TRIGGER, "pointer-coarse:size-10")}
				>
					<MoreHorizontal aria-hidden="true" className="size-4" />
				</DropDrawerTrigger>
				<DropDrawerContent align="end" className="w-56">
					{canSave && (
						<DropDrawerItem onClick={onSave}>
							<Save aria-hidden="true" />
							Save now
						</DropDrawerItem>
					)}
					<DropDrawerItem render={<Link href={ARTICLE_DRAFTS_PATH} />}>
						<FileText aria-hidden="true" />
						Your article drafts
					</DropDrawerItem>
					{published && (
						<DropDrawerItem render={<Link href={articlePath(id)} />}>
							<SquareArrowOutUpRight aria-hidden="true" />
							See the published article
						</DropDrawerItem>
					)}
					{hasDraft && (
						<>
							<DropDrawerSeparator />
							<DropDrawerItem afterClose={onDiscard} variant="destructive">
								<Trash2 aria-hidden="true" />
								{published ? "Discard changes" : "Delete draft"}
							</DropDrawerItem>
						</>
					)}
				</DropDrawerContent>
			</DropDrawer>
			<button
				aria-label={preview ? "Back to writing" : "Preview"}
				className={pillClass(
					false,
					"max-sm:w-9 max-sm:justify-center max-sm:px-0"
				)}
				onClick={() => onPreview(!preview)}
				type="button"
			>
				<PreviewIcon aria-hidden="true" className="size-4" />
				<span className="max-sm:hidden">{preview ? "Write" : "Preview"}</span>
			</button>
			<button
				className={cn(PRIMARY_ACTION, "h-9 px-4")}
				disabled={busy}
				onClick={onPublish}
				type="button"
			>
				{published ? "Update" : "Publish"}
			</button>
		</div>
	);
}
