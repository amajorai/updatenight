"use client";

import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@updatenight/ui/components/dropdown-menu";
import { cn } from "@updatenight/ui/lib/utils";
import { Check, EyeOff, Flag, MoreHorizontal, ThumbsUp } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import {
	type CardFeedbackSurface,
	type CardFeedbackTarget,
	feedbackKey,
} from "@/src/lib/self-library";
import {
	recordFeedback,
	undoFeedback,
	useSelfLibrary,
} from "@/src/lib/self-library-store";
import { ReportDialog, type ReportTarget } from "./report-dialog";

/** How long a leaving card takes to fold away, as in the CSS below. */
const LEAVE_MS = 220;

/** How long the inline "more like this" note stays. */
const NOTE_MS = 6000;

/** How long the Undo snackbar stays. */
const UNDO_MS = 7000;

export interface CardFeedback {
	/** Said "not interested" and done leaving: draw nothing. */
	gone: boolean;
	/** Reported: fold the card away for good, with no Undo. */
	hideReported: () => void;
	/** The card is on its way out: fold it, then it is gone. */
	leaving: boolean;
	/** The person asked for more like it (shown in the menu). */
	more: boolean;
	moreLikeThis: () => void;
	notInterested: () => void;
	/** The note under "More like this" shows right now. */
	noting: boolean;
	/** The card came back with Undo: rise in again. */
	returned: boolean;
	target: CardFeedbackTarget;
	/** The `data-feedback-trigger` value of the card's menu button. */
	triggerKey: string;
	undoMore: () => void;
}

function hiddenMessage(target: CardFeedbackTarget): string {
	if (target.type === "entry") {
		return `${target.name} is hidden. You'll see less like it.`;
	}
	return target.type === "news"
		? "Story hidden. You'll see fewer like it."
		: "Post hidden. You'll see fewer like it.";
}

function focusLater(selector: string) {
	// The snackbar and a card that comes back draw on the next frame.
	window.setTimeout(() => {
		document.querySelector<HTMLElement>(selector)?.focus();
	}, 60);
}

/**
 * The Undo snackbar of a hidden card, drawn like every other toast
 * (packages/ui/src/styles/toast.css): the popover's surface, a muted chip for
 * the icon and the site's pill for the action.
 */
function UndoSnackbar({
	message,
	onUndo,
	undoKey,
}: {
	message: string;
	onUndo: () => void;
	undoKey: string;
}) {
	return (
		<div className="flex w-full items-center gap-3 rounded-3xl bg-popover py-3 pr-3 pl-4 text-popover-foreground text-sm shadow-lg ring-1 ring-foreground/5 sm:w-[356px] dark:ring-foreground/10">
			<span className="grid size-7 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground">
				<EyeOff aria-hidden="true" className="size-4" />
			</span>
			<p className="min-w-0 flex-1 font-medium leading-5">{message}</p>
			<button
				className="h-9 shrink-0 cursor-pointer rounded-full bg-primary px-4 font-medium text-[13px] text-primary-foreground outline-none transition-colors hover:bg-primary/85 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-popover"
				data-undo-for={undoKey}
				onClick={onUndo}
				type="button"
			>
				Undo
			</button>
		</div>
	);
}

/**
 * The two card actions of one card: "Not interested" folds the card away
 * and offers Undo in a snackbar; "More like this" keeps the card and says so
 * on it for a few seconds. Both are kept in the self library.
 */
export function useCardFeedback(
	target: CardFeedbackTarget,
	surface: CardFeedbackSurface
): CardFeedback {
	const library = useSelfLibrary();
	const key = feedbackKey(target);
	const record = library.feedback[key];
	const [leaving, setLeaving] = useState(false);
	const [returned, setReturned] = useState(false);
	const [noting, setNoting] = useState(false);
	const timers = useRef<number[]>([]);

	useEffect(
		() => () => {
			for (const timer of timers.current) {
				window.clearTimeout(timer);
			}
		},
		[]
	);

	function later(run: () => void, ms: number) {
		timers.current.push(window.setTimeout(run, ms));
	}

	function undoHide() {
		toast.dismiss(`hidden-${key}`);
		undoFeedback(target);
		setLeaving(false);
		setReturned(true);
		focusLater(`[data-feedback-trigger="${key}"]`);
	}

	function notInterested() {
		setNoting(false);
		setLeaving(true);
		later(() => {
			recordFeedback(target, "not-interested", surface);
			setLeaving(false);
		}, LEAVE_MS);
		toast.custom(
			() => (
				<UndoSnackbar
					message={hiddenMessage(target)}
					onUndo={undoHide}
					undoKey={key}
				/>
			),
			{ duration: UNDO_MS, id: `hidden-${key}`, unstyled: true }
		);
		focusLater(`[data-undo-for="${key}"]`);
	}

	function hideReported() {
		setNoting(false);
		setLeaving(true);
		later(() => {
			recordFeedback(target, "not-interested", surface);
			setLeaving(false);
		}, LEAVE_MS);
	}

	function moreLikeThis() {
		recordFeedback(target, "more-like-this", surface);
		setNoting(true);
		later(() => setNoting(false), NOTE_MS);
	}

	function undoMore() {
		undoFeedback(target);
		setNoting(false);
		focusLater(`[data-feedback-trigger="${key}"]`);
	}

	return {
		gone: record?.action === "not-interested" && !leaving,
		hideReported,
		leaving,
		more: record?.action === "more-like-this",
		moreLikeThis,
		noting,
		notInterested,
		returned,
		target,
		triggerKey: key,
		undoMore,
	};
}

/**
 * Draws its children only while the card they belong to is not hidden: for
 * the lines under a card that live outside it, such as a component's library.
 */
export function UnlessHidden({
	children,
	target,
}: {
	children: React.ReactNode;
	target: Pick<CardFeedbackTarget, "id" | "type">;
}) {
	const library = useSelfLibrary();
	return library.feedback[feedbackKey(target)]?.action === "not-interested"
		? null
		: children;
}

/** Class names of a card that leaves or comes back. */
export function feedbackMotion(feedback: CardFeedback): string {
	return cn(
		feedback.leaving && "un-card-leave",
		feedback.returned && "un-arrive"
	);
}

/** The two items, to add to a card menu that is already there. */
export function CardFeedbackItems({
	feedback,
	separated = true,
}: {
	feedback: CardFeedback;
	/** Draw the thin space above them, after the menu's own items. */
	separated?: boolean;
}) {
	return (
		<>
			{separated && <DropdownMenuSeparator />}
			<DropdownMenuItem onClick={feedback.notInterested}>
				<EyeOff aria-hidden="true" />
				Not interested
			</DropdownMenuItem>
			<DropdownMenuItem
				onClick={feedback.more ? feedback.undoMore : feedback.moreLikeThis}
			>
				{feedback.more ? (
					<Check aria-hidden="true" />
				) : (
					<ThumbsUp aria-hidden="true" />
				)}
				{feedback.more ? "Asked for more like this" : "More like this"}
			</DropdownMenuItem>
		</>
	);
}

/** The small round "..." button of a card. */
export const CARD_MENU_TRIGGER =
	"inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-foreground/45 outline-none transition-colors hover:bg-foreground/10 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-expanded:bg-foreground/10 aria-expanded:text-foreground";

/**
 * A card menu of its own, for the feed rows: a quiet "..." that is always
 * there (a phone has no hover), with the two actions. The menu takes the
 * arrow keys, and Esc closes it and gives the focus back to the button.
 *
 * Why For you shows the row is said here, once, for the person who asks:
 * the same line over every row of the feed was noise.
 */
export function CardFeedbackMenu({
	className,
	feedback,
	label,
	reason,
	report,
}: {
	className?: string;
	feedback: CardFeedback;
	/** What the button says to a screen reader, e.g. "More for this story". */
	label: string;
	/** Why For you shows the row, e.g. "Because you saved Zed". */
	reason?: string;
	/** Adds "Report ..." under the two actions, as X and Threads do. */
	report?: ReportTarget;
}) {
	const reasonId = useId();
	const [reporting, setReporting] = useState(false);
	const [everReported, setEverReported] = useState(false);
	return (
		<>
			<DropdownMenu>
				<DropdownMenuTrigger
					aria-label={label}
					className={cn(CARD_MENU_TRIGGER, className)}
					data-feedback-trigger={feedback.triggerKey}
				>
					<MoreHorizontal aria-hidden="true" className="size-4" />
				</DropdownMenuTrigger>
				<DropdownMenuContent
					align="end"
					aria-describedby={reason ? reasonId : undefined}
					className="w-60"
				>
					{reason && (
						<p
							className="text-pretty px-3 pt-2 pb-1.5 text-[12.5px] text-foreground/55 leading-snug"
							data-feed-reason=""
							id={reasonId}
						>
							{reason}
						</p>
					)}
					<CardFeedbackItems feedback={feedback} separated={false} />
					{report && (
						<>
							<DropdownMenuSeparator />
							<DropdownMenuItem
								data-report-item=""
								onClick={() => {
									setEverReported(true);
									setReporting(true);
								}}
								variant="destructive"
							>
								<Flag aria-hidden="true" />
								Report {report.noun}
							</DropdownMenuItem>
						</>
					)}
				</DropdownMenuContent>
			</DropdownMenu>
			{/* Mounted on the first "Report", not with every card: a feed has many
			    cards, and the dialog's router hooks need a mounted app router. It
			    stays mounted after, so it can animate closed. */}
			{report && everReported && (
				<ReportDialog
					onOpenChange={setReporting}
					onReported={feedback.hideReported}
					open={reporting}
					target={report}
				/>
			)}
		</>
	);
}

/**
 * Says on the card that "More like this" was taken, with a way back. It
 * shows for a few seconds after the choice; the menu keeps a check after.
 */
export function MoreLikeThisNote({
	className,
	feedback,
}: {
	className?: string;
	feedback: CardFeedback;
}) {
	if (!feedback.noting) {
		return null;
	}
	const { target } = feedback;
	let what = "More posts like this";
	if (target.type === "entry") {
		what = `More like ${target.name}`;
	} else if (target.type === "news") {
		what = "More stories like this";
	}
	return (
		<p
			className={cn(
				"un-arrive relative z-10 inline-flex max-w-full items-center gap-2 rounded-[16px] bg-foreground py-1 pr-1 pl-2.5 text-[13px] text-background leading-snug",
				className
			)}
			role="status"
		>
			<Check aria-hidden="true" className="size-3.5 shrink-0" />
			{/* Wraps on a narrow card rather than cutting the name off. */}
			<span className="min-w-0 text-pretty py-0.5">{what} in For you</span>
			<button
				className="h-6 shrink-0 cursor-pointer rounded-full bg-background/15 px-2.5 font-medium text-[12.5px] outline-none transition-colors hover:bg-background/25 focus-visible:ring-2 focus-visible:ring-background"
				onClick={feedback.undoMore}
				type="button"
			>
				Undo
			</button>
		</p>
	);
}
