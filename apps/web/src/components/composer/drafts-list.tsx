"use client";

import type { SavedPostDraft } from "@updatenight/types";
import { Trash2 } from "lucide-react";
import { useRef } from "react";
import { ContentSkeleton } from "@/src/components/skeletons/content-skeleton";
import { postExcerpt } from "../community/thread/thread-model";
import { postTypeLabel } from "./post-panel";
import { savedLine } from "./saved-drafts";

const TEXT_LINE = "px-3 py-3 text-[13.5px] text-foreground/60 leading-relaxed";

/** The shape of one draft, for the skeleton. */
function DraftSample({ words }: { words: string }) {
	return (
		<div className="flex items-center gap-1">
			<div className="flex min-w-0 flex-1 flex-col px-2 py-2">
				<p className="w-full truncate text-[14px]">{words}</p>
				<p className="text-[12.5px]">Post, saved 2h ago</p>
			</div>
			<div className="flex size-9 shrink-0 items-center justify-center">
				<div className="size-4 rounded-sm bg-muted" />
			</div>
		</div>
	);
}

/**
 * The saved drafts, newest first: a press on one opens it in the box, the bin
 * deletes it.
 */
export function DraftsList({
	busy,
	drafts,
	onOpen,
	onRemove,
	onRetry,
	problem,
}: {
	/** A draft is being saved, so none can be opened yet. */
	busy: boolean;
	/** Null until they have loaded. */
	drafts: SavedPostDraft[] | null;
	onOpen: (draft: SavedPostDraft) => void;
	onRemove: (draft: SavedPostDraft) => void;
	onRetry: () => void;
	problem: string | null;
}) {
	const box = useRef<HTMLDivElement>(null);
	const now = Date.now();

	return (
		<div className="outline-none" ref={box} tabIndex={-1}>
			{problem && (
				<div className="flex items-center gap-2 pr-2" role="alert">
					<p className={`${TEXT_LINE} min-w-0 flex-1`}>{problem}</p>
					<button
						className="h-9 shrink-0 rounded-full px-3.5 font-medium text-[13.5px] outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
						onClick={onRetry}
						type="button"
					>
						Retry
					</button>
				</div>
			)}
			{!(drafts || problem) && (
				<ContentSkeleton label="Loading your drafts">
					<div className="flex flex-col p-1">
						<DraftSample words="The first words of a draft that is saved here" />
						<DraftSample words="Another draft" />
					</div>
				</ContentSkeleton>
			)}
			{drafts?.length === 0 && !problem && (
				<p className={TEXT_LINE}>
					No drafts yet. Save draft keeps a post here until you finish it.
				</p>
			)}
			{drafts && drafts.length > 0 && (
				<ul className="flex flex-col p-1">
					{drafts.map((draft) => {
						const words = postExcerpt(draft.markdown, 90) || "Only photos";
						return (
							<li className="flex items-center gap-1" key={draft.key}>
								<button
									className="flex min-w-0 flex-1 flex-col rounded-lg px-2 py-2 text-left outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
									disabled={busy}
									onClick={() => onOpen(draft)}
									type="button"
								>
									<span className="w-full truncate text-[14px] text-foreground">
										{words}
									</span>
									<span className="text-[12.5px] text-foreground/60">
										{savedLine(draft, postTypeLabel(draft.type), now)}
									</span>
								</button>
								<button
									aria-label={`Delete draft: ${words}`}
									className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-foreground/60 outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
									onClick={() => {
										// The row goes, and the focus must not go with it.
										box.current?.focus({ preventScroll: true });
										onRemove(draft);
									}}
									type="button"
								>
									<Trash2 aria-hidden="true" className="size-4" />
								</button>
							</li>
						);
					})}
				</ul>
			)}
		</div>
	);
}
