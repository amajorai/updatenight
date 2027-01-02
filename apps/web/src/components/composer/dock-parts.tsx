"use client";

import { UserAvatar } from "@updatenight/ui/components/user-avatar";
import { cn } from "@updatenight/ui/lib/utils";
import { PenLine, Search, Sparkles, X } from "lucide-react";
import Link from "next/link";
import type { KeyboardEvent, Ref } from "react";
import type { ComposerViewer, DockMode } from "./composer-model";
import { SEARCH_MAX_LENGTH, SEARCH_PROMPT } from "./composer-model";
import { modePanelId } from "./mode-row";

/** The dock's surface: a soft shadow, no ring and no border. */
export const SURFACE =
	"bg-popover text-popover-foreground shadow-[0_12px_32px_-12px_rgb(0_0_0/0.28)] dark:shadow-[0_12px_32px_-12px_rgb(0_0_0/0.7)]";
/** A visitor's dock, which does not change size, only eases its corners. */
export const EASE =
	"transition-[border-radius,box-shadow] duration-180 ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none";
export const SOLID_BUTTON =
	"inline-flex h-9 shrink-0 items-center justify-center rounded-full bg-foreground px-5 font-medium text-[14px] text-background outline-none transition-opacity hover:opacity-85 focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40";
export const QUIET_BUTTON =
	"inline-flex size-9 items-center justify-center rounded-full text-[14px] text-foreground/60 outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40 sm:w-auto sm:px-3.5 sm:hover:bg-transparent";

const MODE_ICONS = { ai: Sparkles, post: PenLine, search: Search };

/** The "Replying to @name" chip over the editor. */
export function ReplyChip({
	handle,
	onClear,
	removable,
}: {
	handle: string;
	onClear: () => void;
	removable: boolean;
}) {
	return (
		<div className="flex">
			<span
				className={cn(
					"inline-flex h-7 min-w-0 items-center gap-1 rounded-full bg-muted pl-2.5 text-[13px] text-foreground/70",
					removable ? "pr-1" : "pr-2.5"
				)}
			>
				<span aria-hidden="true">↳</span>
				<span className="truncate">Replying to @{handle}</span>
				{removable && (
					<button
						aria-label={`Stop replying to @${handle}`}
						className="inline-flex size-5 shrink-0 items-center justify-center rounded-full text-foreground/60 outline-none transition-colors hover:bg-background hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
						onClick={onClear}
						onMouseDown={(event) => event.preventDefault()}
						type="button"
					>
						<X aria-hidden="true" className="size-3.5" />
					</button>
				)}
			</span>
		</div>
	);
}

/**
 * The dock at rest: one pill that opens it. A signed-in person sees their
 * picture and the prompt, or the first words of their draft, only as long as
 * its words; the surface around it is the dock's shell, which grows into the
 * editor. A visitor sees a full-width pill with the prompt and Sign up.
 */
export function RestingPill({
	draftLine,
	mode,
	onOpen,
	onSignUp,
	pillRef,
	prompt,
	signUpHref,
	viewer,
}: {
	/** The first words of the saved draft, shown in place of the prompt. */
	draftLine: string;
	mode: DockMode;
	onOpen: () => void;
	/** Keeps what a visitor wants to write, for after the sign-up. */
	onSignUp: () => void;
	pillRef: Ref<HTMLButtonElement>;
	prompt: string;
	signUpHref: string;
	viewer: ComposerViewer | null;
}) {
	if (!viewer) {
		return (
			<div
				className={cn(
					SURFACE,
					EASE,
					"flex h-12 w-full items-center gap-2 rounded-full pr-1.5 pl-1.5 md:h-13"
				)}
			>
				<button
					className="flex h-full min-w-0 flex-1 items-center gap-2.5 rounded-full pl-2.5 text-left text-[15px] text-foreground/60 outline-none focus-visible:ring-2 focus-visible:ring-ring"
					onClick={onOpen}
					ref={pillRef}
					type="button"
				>
					{mode === "search" && (
						<Search aria-hidden="true" className="size-4 shrink-0" />
					)}
					<span className="min-w-0 truncate">{prompt}</span>
				</button>
				<Link className={SOLID_BUTTON} href={signUpHref} onClick={onSignUp}>
					Sign up
				</Link>
			</div>
		);
	}
	const showDraft = mode === "post" && draftLine.length > 0;
	const ModeIcon = MODE_ICONS[mode];
	return (
		<button
			aria-label={mode === "search" ? SEARCH_PROMPT : prompt}
			className="flex h-12 w-full items-center gap-2.5 rounded-full pr-2.5 pl-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset md:h-13"
			onClick={onOpen}
			ref={pillRef}
			type="button"
		>
			<UserAvatar
				className="size-8 shrink-0"
				image={viewer.image}
				name={viewer.name}
			/>
			<span
				className={cn(
					"min-w-0 flex-1 truncate text-[15px]",
					showDraft ? "text-foreground/80" : "text-foreground/60"
				)}
			>
				{showDraft ? draftLine : prompt}
			</span>
			<span
				aria-hidden="true"
				className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-foreground/60"
			>
				<ModeIcon className="size-3.5" />
			</span>
		</button>
	);
}

/** The search box of the dock's Search tab; the results open above it. */
export function SearchBox({
	activeOptionId,
	expanded,
	listId,
	onClear,
	onKeyDown,
	onQuery,
	query,
}: {
	activeOptionId: string | undefined;
	expanded: boolean;
	listId: string;
	onClear: () => void;
	onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
	onQuery: (query: string) => void;
	query: string;
}) {
	return (
		<div
			aria-labelledby={`${modePanelId(listId, "search")}-tab`}
			className="flex h-11 items-center gap-2.5 pl-1"
			id={modePanelId(listId, "search")}
			role="tabpanel"
		>
			<Search
				aria-hidden="true"
				className="size-4 shrink-0 text-foreground/45"
			/>
			<input
				aria-activedescendant={activeOptionId}
				aria-autocomplete="list"
				aria-controls={listId}
				aria-expanded={expanded}
				aria-label={SEARCH_PROMPT}
				autoComplete="off"
				className="h-full min-w-0 flex-1 bg-transparent text-[15px] text-foreground outline-none placeholder:text-foreground/60"
				enterKeyHint="search"
				maxLength={SEARCH_MAX_LENGTH}
				onChange={(event) => onQuery(event.target.value)}
				onKeyDown={onKeyDown}
				placeholder={SEARCH_PROMPT}
				role="combobox"
				spellCheck={false}
				type="text"
				value={query}
			/>
			{query && (
				<button
					aria-label="Clear the search"
					className="inline-flex size-8 shrink-0 items-center justify-center rounded-full text-foreground/60 outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
					onClick={onClear}
					onMouseDown={(event) => event.preventDefault()}
					type="button"
				>
					<X aria-hidden="true" className="size-4" />
				</button>
			)}
		</div>
	);
}
