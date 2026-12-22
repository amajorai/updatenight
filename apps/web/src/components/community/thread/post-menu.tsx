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
import { BarChart3, Flag, Link2, MoreHorizontal, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { CARD_MENU_TRIGGER } from "@/src/components/card-feedback/card-feedback";
import { ReportDialog } from "@/src/components/card-feedback/report-dialog";
import { apiDelete } from "@/src/lib/api";
import { postStatsPath } from "@/src/lib/follows";
import { deletedPosts } from "@/src/lib/live-state";
import { postPath } from "./thread-model";

/** "post" or "reply", as the menu and the dialogs say it. */
function nounOf(post: Pick<CommunityPost, "type">): "post" | "reply" {
	return post.type === "reply" ? "reply" : "post";
}

function DeleteDialog({
	noun,
	onDelete,
	onOpenChange,
	open,
	working,
}: {
	noun: string;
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
 * when it is the viewer's own, see its stats or delete it.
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
	onGone: () => void;
	post: Pick<CommunityPost, "author" | "id" | "type">;
}) {
	const noun = nounOf(post);
	const [reporting, setReporting] = useState(false);
	const [everReported, setEverReported] = useState(false);
	const [deleting, setDeleting] = useState(false);
	const [working, setWorking] = useState(false);

	async function copyLink() {
		try {
			await navigator.clipboard.writeText(
				new URL(postPath(post.id), window.location.origin).toString()
			);
			toast.success("Link copied");
		} catch {
			toast.error("Could not copy the link.");
		}
	}

	async function remove() {
		setWorking(true);
		try {
			await apiDelete(`/api/community/posts/${post.id}`);
			setDeleting(false);
			toast.success(noun === "reply" ? "Reply deleted" : "Post deleted");
			deletedPosts.set(post.id, "deleted");
			onGone();
		} catch (error) {
			toast.error(
				error instanceof Error ? error.message : `Could not delete the ${noun}.`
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
				>
					<MoreHorizontal aria-hidden="true" className="size-4" />
				</DropDrawerTrigger>
				<DropDrawerContent align="end" className="w-52">
					<DropDrawerItem onClick={copyLink}>
						<Link2 aria-hidden="true" />
						Copy link
					</DropDrawerItem>
					{mine && (
						<DropDrawerItem render={<Link href={postStatsPath(post.id)} />}>
							<BarChart3 aria-hidden="true" />
							See stats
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
					onReported={onGone}
					open={reporting}
					target={{ noun, targetId: post.id, targetType: noun }}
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
