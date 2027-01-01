"use client";

import type { CommunityPost } from "@updatenight/types";
import { Button } from "@updatenight/ui/components/button";
import {
	Credenza,
	CredenzaContent,
	CredenzaDescription,
	CredenzaFooter,
	CredenzaHeader,
	CredenzaTitle,
} from "@updatenight/ui/components/credenza";
import {
	DropDrawer,
	DropDrawerContent,
	DropDrawerItem,
	DropDrawerSeparator,
	DropDrawerTrigger,
} from "@updatenight/ui/components/drop-drawer";
import { cn } from "@updatenight/ui/lib/utils";
import {
	BarChart3,
	Flag,
	History,
	Link2,
	MoreHorizontal,
	Pencil,
	ShieldCheck,
	Trash2,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { CARD_MENU_TRIGGER } from "@/src/components/card-feedback/card-feedback";
import { ReportDialog } from "@/src/components/card-feedback/report-dialog";
import { apiDelete } from "@/src/lib/api";
import { problemText } from "@/src/lib/api-error";
import { articleEditPath, postPagePath } from "@/src/lib/articles";
import { postStatsPath } from "@/src/lib/follows";
import { type GoneWhy, gonePosts } from "@/src/lib/live-state";
import { useViewer } from "@/src/lib/use-viewer";
import { EditPostDialog } from "../edit-post/edit-post-dialog";
import { openPostHistory } from "../post-history/history-address";
import { ReactionSwitchItem } from "../reactions/reaction-switch-item";

type Noun = "article" | "post" | "reply";

const DELETED: Record<Noun, string> = {
	article: "Article deleted",
	post: "Post deleted",
	reply: "Reply deleted",
};

/** What it is, as the menu and the dialogs say it. */
function nounOf(post: Pick<CommunityPost, "article" | "type">): Noun {
	if (post.article) {
		return "article";
	}
	return post.type === "reply" ? "reply" : "post";
}

function DeleteDialog({
	noun,
	onDelete,
	onOpenChange,
	open,
	working,
}: {
	noun: Noun;
	onDelete: () => void;
	onOpenChange: (open: boolean) => void;
	open: boolean;
	working: boolean;
}) {
	return (
		<Credenza onOpenChange={onOpenChange} open={open}>
			<CredenzaContent className="gap-4 sm:max-w-sm">
				<CredenzaHeader>
					<CredenzaTitle>Delete this {noun}?</CredenzaTitle>
					<CredenzaDescription>
						It goes for good. Replies to it stay, under a note that it was
						deleted.
						{noun !== "article" &&
							" If you edited it, moderators can still see its versions."}
					</CredenzaDescription>
				</CredenzaHeader>
				<CredenzaFooter>
					<Button
						onClick={() => onOpenChange(false)}
						type="button"
						variant="ghost"
					>
						Cancel
					</Button>
					<Button
						disabled={working}
						onClick={onDelete}
						type="button"
						variant="destructive"
					>
						Delete
					</Button>
				</CredenzaFooter>
			</CredenzaContent>
		</Credenza>
	);
}

/**
 * The "..." of a post or reply in a thread: copy its link, report it, or,
 * when it is the viewer's own, edit it, see its stats or delete it. Moderators
 * can change the words of anybody's and open every version of it.
 */
export function PostMenu({
	className,
	mine,
	onGone,
	post,
}: {
	className?: string;
	/** The viewer wrote it, so it can be deleted rather than reported. */
	mine: boolean;
	/** The post was reported or deleted: take it off the page. */
	onGone: (why: GoneWhy) => void;
	post: Pick<
		CommunityPost,
		| "article"
		| "attachments"
		| "author"
		| "body"
		| "edited"
		| "id"
		| "reactions"
		| "tags"
		| "type"
	>;
}) {
	const noun = nounOf(post);
	const moderator =
		useViewer(false).viewer?.role === "admin" && noun !== "article";
	// What a moderator wrote stays; the author can only delete it.
	const mayEdit = mine && !post.article && !post.edited?.byModerator;
	const [editing, setEditing] = useState(false);
	const [reporting, setReporting] = useState(false);
	const [everReported, setEverReported] = useState(false);
	const [deleting, setDeleting] = useState(false);
	const [working, setWorking] = useState(false);

	async function copyLink() {
		try {
			await navigator.clipboard.writeText(
				new URL(postPagePath(post), window.location.origin).toString()
			);
			toast.success("Link copied");
		} catch {
			toast.error("Could not copy the link.");
		}
	}

	/** Every copy of the post on the site goes, not only this one. */
	function leave(why: GoneWhy) {
		gonePosts.set(post.id, why);
		onGone(why);
	}

	async function remove() {
		setWorking(true);
		try {
			await apiDelete(`/api/community/posts/${post.id}`);
			setDeleting(false);
			toast.success(DELETED[noun]);
			leave("deleted");
		} catch (error) {
			toast.error(
				problemText(error, `Could not delete the ${noun}. Try again.`)
			);
		} finally {
			setWorking(false);
		}
	}

	return (
		<>
			<DropDrawer>
				<DropDrawerTrigger
					aria-label={`More for ${post.author.name}'s ${noun}`}
					className={cn(CARD_MENU_TRIGGER, className)}
					data-hold-trigger=""
				>
					<MoreHorizontal aria-hidden="true" className="size-4" />
				</DropDrawerTrigger>
				<DropDrawerContent align="end" className="w-52">
					<DropDrawerItem onClick={copyLink}>
						<Link2 aria-hidden="true" />
						Copy link
					</DropDrawerItem>
					{mine && post.article && (
						<DropDrawerItem render={<Link href={articleEditPath(post.id)} />}>
							<Pencil aria-hidden="true" />
							Edit article
						</DropDrawerItem>
					)}
					{mayEdit && (
						<DropDrawerItem afterClose={() => setEditing(true)}>
							<Pencil aria-hidden="true" />
							Edit {noun}
						</DropDrawerItem>
					)}
					{mine && (
						<DropDrawerItem render={<Link href={postStatsPath(post.id)} />}>
							<BarChart3 aria-hidden="true" />
							See stats
						</DropDrawerItem>
					)}
					{mine && noun !== "reply" && <ReactionSwitchItem post={post} />}
					{moderator && !mine && (
						<DropDrawerItem afterClose={() => setEditing(true)}>
							<ShieldCheck aria-hidden="true" />
							Edit as moderator
						</DropDrawerItem>
					)}
					{moderator && (
						<DropDrawerItem afterClose={() => openPostHistory(post.id)}>
							<History aria-hidden="true" />
							Edit history
						</DropDrawerItem>
					)}
					<DropDrawerSeparator />
					{mine ? (
						<DropDrawerItem
							afterClose={() => setDeleting(true)}
							variant="destructive"
						>
							<Trash2 aria-hidden="true" />
							Delete {noun}
						</DropDrawerItem>
					) : (
						<DropDrawerItem
							afterClose={() => setReporting(true)}
							data-report-item=""
							onClick={() => setEverReported(true)}
							variant="destructive"
						>
							<Flag aria-hidden="true" />
							Report {noun}
						</DropDrawerItem>
					)}
				</DropDrawerContent>
			</DropDrawer>
			{everReported && (
				<ReportDialog
					onOpenChange={setReporting}
					onReported={() => leave("unavailable")}
					open={reporting}
					target={{
						noun,
						targetId: post.id,
						// To a moderator an article is the post it hangs on.
						targetType: noun === "reply" ? "reply" : "post",
					}}
				/>
			)}
			{noun !== "article" && (mayEdit || (moderator && !mine)) && (
				<EditPostDialog
					moderator={!mine}
					noun={noun}
					onOpenChange={setEditing}
					open={editing}
					post={post}
				/>
			)}
			{mine && (
				<DeleteDialog
					noun={noun}
					onDelete={remove}
					onOpenChange={setDeleting}
					open={deleting}
					working={working}
				/>
			)}
		</>
	);
}
