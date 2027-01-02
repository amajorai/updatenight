"use client";

import type { CommunityPost, ShowcaseProject } from "@updatenight/types";
import { cn } from "@updatenight/ui/lib/utils";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import type { KeyboardEvent } from "react";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { COMPOSE_ID } from "@/src/lib/compose-events";
import { ReplyDock } from "../community/thread/reply-dock";
import { loginHref, postExcerpt } from "../community/thread/thread-model";
import { AskPanel } from "./ask-panel";
import {
	type ComposerViewer,
	carryText,
	type DockMode,
	type DockPlace,
	dockTabs,
	draftScope,
	escapeStep,
	isReplyPlace,
	nextMode,
	promptText,
	replyChip,
	replyPayload,
} from "./composer-model";
import { ComposerSlot } from "./composer-slot";
import {
	composerActions,
	composerStore,
	useComposerStore,
	usePublishComposerContext,
} from "./composer-store";
import {
	composerContextOf,
	isIdle,
	useKeyboardCap,
	useLeaveDock,
	useOwnProjects,
} from "./dock-helpers";
import { EASE, RestingPill, SearchBox, SURFACE } from "./dock-parts";
import { DraftBar } from "./draft-bar";
import { ModeRow } from "./mode-row";
import { PostPanel, SignUpPanel } from "./post-panel";
import { SearchPanel, searchOptionId } from "./search-panel";
import { isSizeKey, SizeButtons } from "./size-buttons";
import { useComposeForm } from "./use-compose-form";
import { useComposerFrame } from "./use-composer-frame";
import { useDockCalls } from "./use-dock-calls";
import { useDockDraft } from "./use-dock-draft";
import { useDockSearch } from "./use-dock-search";
import { signUpToWrite, useSignedUpCall } from "./use-signed-up-call";

// Only signed-in people get the moving shell, so visitors do not download the
// animation library it needs.
const DockShell = dynamic(() =>
	import("./dock-shell").then((module) => module.DockShell)
);
const ComposerDialog = dynamic(() =>
	import("./composer-dialog").then((module) => module.ComposerDialog)
);

/**
 * The one composer of the site, floating at the foot of the feed and of
 * every thread: a short pill at rest that grows into the editor while you
 * write, at most half the screen high with the words scrolling inside, and
 * folds back when you leave it with nothing written. On the feed it writes new
 * posts, on a post or under a news story or catalog entry it writes replies,
 * its Search tab looks up posts, people and projects before you write, and
 * its AI tab asks the Update Night chat, which opens with the question.
 * It keeps a draft per place, answers a picked reply with the "Replying to"
 * chip, and stands on the on-screen keyboard. A button moves it to a large
 * dialog and back. Put it last in its column, so it can stick.
 */
export function FloatingComposer({
	onSent,
	place,
	projects,
	returnTo,
	viewer,
}: {
	/** A reply was sent from the dock, with the reply as saved. */
	onSent?: (post: CommunityPost) => void;
	place: DockPlace;
	/** The viewer's projects, to attach to a post; fetched when not given. */
	projects?: ShowcaseProject[];
	/** The page to come back to after signing up or in. */
	returnTo: string;
	viewer: ComposerViewer | null;
}) {
	const router = useRouter();
	const listId = useId();
	const dock = useRef<HTMLDivElement>(null);
	const storeMode = useComposerStore((store) => store.mode);
	const pendingInsert = useComposerStore((store) => store.pendingInsert);
	const replies = isReplyPlace(place);
	const scope = draftScope(place);
	const signedIn = viewer !== null;
	const tabs = dockTabs(place, signedIn);
	const mode = tabs.find((tab) => tab.mode === storeMode)?.mode ?? "post";

	const frame = useComposerFrame({ dock, signedIn });
	const { close, expanded, focusBox, hold, host, inside, open, show } = frame;
	const [question, setQuestion] = useState("");

	const form = useComposeForm();
	const draft = useDockDraft({ form, replies, scope, viewer });
	const ownProjects = useOwnProjects(open && signedIn && !replies, projects);
	const keyboardCap = useKeyboardCap();
	const search = useDockSearch({
		on: open && mode === "search",
		onGo: (href) => {
			close("elsewhere");
			router.push(href);
		},
	});
	const { activeRow, panelOpen, query } = search;
	const chip = replyChip(place, draft.replyTo);
	const prompt = promptText(place, mode, signedIn);

	usePublishComposerContext(composerContextOf(place));

	// Leaving the page puts the next dock back on its first tab.
	useEffect(() => () => composerActions.setMode("post"), []);

	function openIn(next: DockMode) {
		composerActions.setMode(next);
		search.openPanel();
		show();
	}

	// Text put in from elsewhere, such as an answer of the AI chat.
	const draftMarkdown = useRef(form.draft.markdown);
	draftMarkdown.current = form.draft.markdown;
	const { replaceText } = form;
	useEffect(() => {
		// Not before the draft is back, which would take the place of the text.
		if (!(pendingInsert && draft.ready)) {
			return;
		}
		const current = draftMarkdown.current.trim();
		replaceText(
			current ? `${current}\n\n${pendingInsert.text}` : pendingInsert.text
		);
		composerActions.takePendingInsert(pendingInsert.id);
		show();
	}, [pendingInsert, draft.ready, replaceText, show]);

	useDockCalls({ draft, openIn, place, returnTo, viewer });
	useSignedUpCall({ draft, openIn, place, viewer });

	function switchMode(next: DockMode) {
		if (next === mode) {
			return;
		}
		const carried = carryText({
			from: mode,
			postText: form.draft.text,
			query,
			question,
			to: next,
		});
		search.search(carried.query);
		setQuestion(carried.question);
		if (carried.postText !== null && viewer) {
			form.replaceText(carried.postText);
		}
		openIn(next);
	}

	function cycleOnTab(event: KeyboardEvent<HTMLElement>, empty: boolean) {
		if (
			event.key !== "Tab" ||
			!empty ||
			event.altKey ||
			event.ctrlKey ||
			event.metaKey ||
			event.nativeEvent.isComposing
		) {
			return false;
		}
		const next = nextMode(tabs, mode, event.shiftKey ? -1 : 1);
		if (next === null) {
			return false;
		}
		event.preventDefault();
		switchMode(next);
		return true;
	}

	function cancel() {
		// What is on its way can no longer be taken back.
		if (form.saving) {
			return;
		}
		form.clear(true);
		draft.reset();
		close();
	}

	/** The chat has the question: the dock folds and is for posts again. */
	function asked() {
		setQuestion("");
		close("elsewhere");
		composerActions.setMode("post");
	}

	async function send() {
		const to = replyPayload(place, draft.replyTo);
		const sent = await form.send(
			to ? { kind: "reply", to } : draft.target,
			draft.sendingKey
		);
		if (!sent) {
			return;
		}
		draft.posted(sent.left);
		if (!sent.left) {
			close();
		}
		if (!to) {
			router.refresh();
		} else if (sent.post) {
			onSent?.(sent.post);
		}
	}

	function onDockKeyDown(event: KeyboardEvent<HTMLDivElement>) {
		if (!inside(event.target)) {
			return;
		}
		if (open && signedIn && isSizeKey(event)) {
			event.preventDefault();
			frame.toggleSize();
		} else if (event.key === "Escape" && frame.choosing.current === null) {
			// An open list of choices closes first, and by itself.
			onEscape(event);
		}
	}

	function onEscape(event: KeyboardEvent<HTMLDivElement>) {
		// The dialog would close on it too, whatever it was for.
		if (expanded) {
			event.nativeEvent.stopPropagation();
		}
		// Escape ends the word that is being typed, not the post.
		if (event.defaultPrevented || event.nativeEvent.isComposing) {
			return;
		}
		event.preventDefault();
		const step = escapeStep({
			chipRemovable: chip?.removable === true && mode === "post",
			expanded: open,
			panelOpen,
		});
		if (step === "panel") {
			search.closePanel(true);
		} else if (step === "chip") {
			draft.setReplyTo(null);
		} else if (step === "collapse") {
			close("pill");
		} else if (document.activeElement instanceof HTMLElement) {
			document.activeElement.blur();
		}
	}

	// Focus leaving the dock folds it back to the short pill when nothing is
	// written, searched for or being sent, and in Search folds the results, so
	// they do not hang over the page.
	const leave = useLeaveDock({
		choosing: frame.choosing,
		folds: signedIn,
		idle: isIdle({ form, mode, query, question }),
		inside,
		onFold: () => close("elsewhere"),
		onLeave: () => {
			if (composerStore.getState().mode === "search") {
				search.closePanel();
			}
		},
		onPressed: frame.onPlaced,
		stays: expanded,
	});

	function onSearchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
		if (event.nativeEvent.isComposing || event.keyCode === 229) {
			return;
		}
		if (!cycleOnTab(event, query.trim() === "")) {
			search.onKeyDown(event);
		}
	}

	const signUp = signUpToWrite(place, returnTo);

	function postTab() {
		if (!viewer) {
			return <SignUpPanel listId={listId} prompt={prompt} {...signUp} />;
		}
		return (
			<PostPanel
				chip={chip}
				choices={
					replies
						? null
						: {
								allowReactions: draft.allowReactions,
								projectId: draft.projectId,
								projects: ownProjects,
								setAllowReactions: draft.setAllowReactions,
								setProjectId: draft.setProjectId,
								setType: draft.setType,
								type: draft.type,
							}
				}
				expanded={expanded}
				form={form}
				held={frame.held}
				listId={listId}
				onCancel={cancel}
				onClearChip={() => {
					draft.setReplyTo(null);
					focusBox();
				}}
				onHeldChange={hold}
				onKeyDown={(event) =>
					cycleOnTab(event, form.draft.markdown.trim() === "")
				}
				onSend={send}
				prompt={prompt}
				viewer={viewer}
			/>
		);
	}

	function draftBar() {
		return viewer && mode === "post" && !replies ? (
			<DraftBar
				draft={draft}
				form={form}
				onFocusBox={focusBox}
				onFold={() => close("pill")}
				onHeldChange={hold("drafts")}
				signInHref={loginHref(returnTo)}
			/>
		) : null;
	}

	function searchPanel() {
		return panelOpen ? (
			<SearchPanel
				activeIndex={search.activeIndex}
				error={search.found.error}
				inline={expanded}
				listId={listId}
				loading={search.found.loading}
				onOpen={() => close("elsewhere")}
				result={search.found.result}
				rows={search.rows}
			/>
		) : null;
	}

	function openBody() {
		const limited = mode !== "search" && !expanded;
		return (
			<div
				className={cn(
					"flex flex-col gap-2",
					// A visitor's dock keeps its own surface; a signed-in
					// person's sits in the shell that grows.
					!signedIn && [SURFACE, EASE, "rounded-3xl"],
					expanded
						? "min-h-0 flex-1 px-4 pt-3 pb-4 sm:px-5 sm:pt-4 sm:pb-5"
						: "px-3.5 pt-2.5",
					!expanded && mode === "search" && "pb-1.5",
					limited && "max-h-[50dvh] pb-3 md:max-h-[min(50vh,420px)]"
				)}
				style={
					limited && keyboardCap !== null
						? { maxHeight: keyboardCap }
						: undefined
				}
			>
				<ModeRow
					actions={draftBar()}
					active={mode}
					dockId={listId}
					end={
						signedIn && (
							<SizeButtons
								expanded={expanded}
								onClose={() => close("pill")}
								onToggle={frame.toggleSize}
							/>
						)
					}
					onChoose={switchMode}
					tabs={tabs}
				/>
				{mode === "post" && postTab()}
				{mode === "ai" && (
					<AskPanel
						dockId={listId}
						onAsked={asked}
						onKeyDown={(event) => cycleOnTab(event, question.trim() === "")}
						onQuestion={setQuestion}
						question={question}
						tall={expanded}
					/>
				)}
				{mode === "search" && (
					<SearchBox
						activeOptionId={
							activeRow ? searchOptionId(listId, activeRow) : undefined
						}
						expanded={panelOpen}
						listId={listId}
						onClear={() => {
							search.search("");
							focusBox();
						}}
						onKeyDown={onSearchKeyDown}
						onQuery={search.search}
						query={query}
					/>
				)}
				{expanded && searchPanel()}
			</div>
		);
	}

	/** At rest, and under the dialog, which has the composer then. */
	function restingPill() {
		return (
			<RestingPill
				draftLine={
					viewer && !expanded ? postExcerpt(form.draft.markdown, 120) : ""
				}
				mode={mode}
				onOpen={() => openIn(mode)}
				pillRef={frame.pill}
				prompt={prompt}
				viewer={viewer}
				{...signUp}
			/>
		);
	}

	const docked = open && !expanded;
	return (
		<ReplyDock id="composer-dock" reach={dock}>
			{/* biome-ignore lint/a11y/noStaticElementInteractions: Escape and focus leaving fold the dock; every control inside has its own keys */}
			{/* biome-ignore lint/a11y/noNoninteractiveElementInteractions: Escape and focus leaving fold the dock; every control inside has its own keys */}
			<div
				className={cn(
					"mx-auto w-full md:max-w-[640px]",
					// At rest only the short pill takes presses, not the room beside it.
					signedIn && !docked && "pointer-events-none"
				)}
				id={place.kind === "feed" ? COMPOSE_ID : "reply"}
				onBlur={leave.onBlur}
				onKeyDown={onDockKeyDown}
				onPointerDownCapture={leave.onPointerDownCapture}
				ref={dock}
			>
				{docked && searchPanel()}
				{signedIn ? (
					<DockShell open={docked}>
						{docked && host ? (
							<ComposerSlot host={host} onPlaced={frame.onPlaced} />
						) : (
							restingPill()
						)}
					</DockShell>
				) : (
					(open && openBody()) || restingPill()
				)}
				{signedIn && host && open && createPortal(openBody(), host)}
			</div>
			{signedIn && host && frame.mounted && (
				<ComposerDialog
					host={host}
					label={replies ? "Write a reply" : "Write a post"}
					mayClose={frame.mayClose}
					onClose={() => close("pill")}
					onPlaced={frame.onPlaced}
					onReopen={() => openIn(mode)}
					open={expanded}
					picture={frame.picture}
				/>
			)}
		</ReplyDock>
	);
}
