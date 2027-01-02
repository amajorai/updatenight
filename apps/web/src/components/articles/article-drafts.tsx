"use client";

import {
	ARTICLE_TITLE_MAX_LENGTH,
	type ArticleDraftSummary,
} from "@updatenight/types";
import { useConfirm } from "@updatenight/ui/components/confirm-dialog";
import {
	EditableField,
	useEditable,
} from "@updatenight/ui/components/editable";
import { Skeleton } from "@updatenight/ui/components/skeleton";
import { cn } from "@updatenight/ui/lib/utils";
import { FileText, Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { CARD_MENU_TRIGGER } from "@/src/components/card-feedback/card-feedback";
import { EmptyState } from "@/src/components/community/empty-state";
import {
	RULED,
	SECONDARY_ACTION,
} from "@/src/components/gallery/gallery-classes";
import { TimeAgo } from "@/src/components/time-ago";
import { apiDelete, apiGet } from "@/src/lib/api";
import {
	ARTICLE_DRAFTS_API,
	articleDraftApi,
	articleEditPath,
	articleProblem,
	NEW_ARTICLE_PATH,
} from "@/src/lib/articles";
import { renameDraft } from "./rename-draft";
import { savesDone } from "./use-article-draft";

const NO_TITLE = "No title yet";
const DRAFT_TEXT = "min-w-0 flex-1 rounded-2xl px-4 py-3.5";
const DRAFT_TITLE = "font-medium text-[15px] text-foreground";
const ROW_BUTTON = cn(CARD_MENU_TRIGGER, "pointer-coarse:size-11");

function DraftRow({
	draft,
	onDelete,
	onRename,
}: {
	draft: ArticleDraftSummary;
	onDelete: () => void;
	onRename: (title: string) => Promise<boolean | string>;
}) {
	const name = useEditable({
		label: "Article title",
		maxLength: ARTICLE_TITLE_MAX_LENGTH,
		onSave: onRename,
		value: draft.title.trim(),
	});
	const title = name.shown || NO_TITLE;
	const saved = (
		<p className="mt-0.5 text-[13px] text-foreground/60">
			Saved <TimeAgo value={draft.savedAt} />
			{draft.published && " · Changes not published yet"}
		</p>
	);
	return (
		<li className="flex items-center gap-2 pr-3 transition-colors hover:bg-frame/60">
			{name.editing ? (
				<div className={DRAFT_TEXT}>
					<EditableField className={DRAFT_TITLE} edit={name} />
					{saved}
				</div>
			) : (
				<Link
					{...name.opener}
					className={cn(
						DRAFT_TEXT,
						"outline-none focus-visible:ring-2 focus-visible:ring-ring"
					)}
					href={articleEditPath(draft.id)}
					prefetch={false}
				>
					<p className={cn(DRAFT_TITLE, "truncate")}>{title}</p>
					{saved}
				</Link>
			)}
			<button
				aria-label={`Rename the draft ${title}`}
				className={ROW_BUTTON}
				onClick={name.start}
				type="button"
			>
				<Pencil aria-hidden="true" className="size-4" />
			</button>
			<button
				aria-label={`Delete the draft ${title}`}
				className={ROW_BUTTON}
				onClick={onDelete}
				type="button"
			>
				<Trash2 aria-hidden="true" className="size-4" />
			</button>
		</li>
	);
}

/**
 * The articles the reader has not published, newest first: what the server
 * read for the page (`initial`), then once more after the last save is done.
 */
export function ArticleDrafts({
	initial,
}: {
	/** Null when the server could not read them. */
	initial: ArticleDraftSummary[] | null;
}) {
	const [drafts, setDrafts] = useState(initial);
	const [error, setError] = useState<string | null>(null);
	const { confirm, dialog } = useConfirm();

	const load = useCallback(async () => {
		setError(null);
		await savesDone();
		try {
			const result = await apiGet<{ drafts: ArticleDraftSummary[] }>(
				ARTICLE_DRAFTS_API
			);
			setDrafts(result.drafts);
		} catch (reason) {
			setError(articleProblem(reason, "load").text);
		}
	}, []);

	useEffect(() => {
		load();
	}, [load]);

	/** True when it is saved, else why not. */
	async function rename(draft: ArticleDraftSummary, title: string) {
		try {
			await savesDone();
			const savedAt = await renameDraft(draft.id, title);
			setDrafts(
				(list) =>
					list?.map((one) =>
						one.id === draft.id ? { ...one, savedAt, title } : one
					) ?? null
			);
			return true;
		} catch (reason) {
			return articleProblem(reason, "save").text;
		}
	}

	async function remove(draft: ArticleDraftSummary) {
		const sure = await confirm({
			actionLabel: "Delete draft",
			description: draft.published
				? "The published article stays as it is."
				: "The words are gone for good.",
			destructive: true,
			title: `Delete the draft "${draft.title.trim() || NO_TITLE}"?`,
		});
		if (!sure) {
			return;
		}
		try {
			await apiDelete(articleDraftApi(draft.id));
			setDrafts((list) => list?.filter(({ id }) => id !== draft.id) ?? null);
			toast.success("Draft deleted");
		} catch (reason) {
			toast.error(articleProblem(reason, "delete").text);
		}
	}

	if (error) {
		return (
			<div className="rounded-2xl bg-frame px-5 py-10 text-center">
				<p className="text-[14.5px] text-foreground/70" role="alert">
					{error}
				</p>
				<button
					className={cn(SECONDARY_ACTION, "mt-4 bg-background")}
					onClick={load}
					type="button"
				>
					Try again
				</button>
			</div>
		);
	}
	if (!drafts) {
		return (
			<div className="flex flex-col gap-3">
				<span className="sr-only" role="status">
					Loading
				</span>
				<Skeleton className="h-16 w-full rounded-2xl" />
				<Skeleton className="h-16 w-full rounded-2xl" />
			</div>
		);
	}
	return (
		<>
			{drafts.length === 0 ? (
				<EmptyState
					actionHref={NEW_ARTICLE_PATH}
					actionLabel="Write an article"
					description="An article is saved here while you write it, until you publish it."
					icon={FileText}
					title="No article drafts"
				/>
			) : (
				<ul className={cn(RULED, "divide-y divide-border overflow-hidden")}>
					{drafts.map((draft) => (
						<DraftRow
							draft={draft}
							key={draft.id}
							onDelete={() => remove(draft)}
							onRename={(title) => rename(draft, title)}
						/>
					))}
				</ul>
			)}
			{dialog}
		</>
	);
}
