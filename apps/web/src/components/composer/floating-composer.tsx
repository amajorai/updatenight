"use client";

import type { CommunityPost, ShowcaseProject } from "@updatenight/types";
import { cn } from "@updatenight/ui/lib/utils";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import type { KeyboardEvent } from "react";
import { useEffect, useId, useRef, useState } from "react";
import { COMPOSE_EVENT, COMPOSE_ID } from "@/src/lib/compose-events";
import { ReplyDock } from "../community/thread/reply-dock";
import {
	loginHref,
	postExcerpt,
	REPLY_EVENT,
	replyRequestOf,
} from "../community/thread/thread-model";
import {
	type ComposerViewer,
	carryText,
	type DockMode,
	type DockPlace,
	dockTabs,
	draftScope,
	escapeStep,
	isReplyPlace,
	isTypingTarget,
	nextMode,
	promptText,
	replyChip,
	replyPayload,
	searchPageHref,
	searchRows,
	stepRow,
} from "./composer-model";
import {
	composerActions,
	composerStore,
	useComposerStore,
	usePublishComposerContext,
} from "./composer-store";
import {
	composerContextOf,
	focusField,
	isIdle,
	useKeyboardCap,
	useLeaveDock,
	useOwnProjects,
} from "./dock-helpers";
import { EASE, RestingPill, SearchBox, SURFACE } from "./dock-parts";
import { DraftBar } from "./draft-bar";
import { ModeRow } from "./mode-row";
import { PostPanel, SignInPanel } from "./post-panel";
import { SearchPanel, searchOptionId } from "./search-panel";
import { useComposeForm } from "./use-compose-form";
import { useDockDraft } from "./use-dock-draft";
import { useQuickSearch } from "./use-quick-search";

// Only signed-in people get the moving shell, so visitors do not download the
// animation library it needs.
const DockShell = dynamic(() =>
	import("./dock-shell").then((module) => module.DockShell)
);

/**
 * The one composer of the site, floating at the foot of the feed and of
 * every thread: a short pill at rest that grows into the editor while you
 * write, at most half the screen high with the words scrolling inside, and
 * folds back when you leave it with nothing written. On the feed it writes new
 * posts, on a post or under a news story or catalog entry it writes replies,
 * and its Search tab looks up posts, people and projects before you write.
 * It keeps a draft per place, answers a picked reply with the "Replying to"
 * chip, and stands on the on-screen keyboard. Put it last in its column, so
 * it can stick.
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
	/** The page to come back to after signing in. */
	returnTo: string;
	viewer: ComposerViewer | null;
}) {
	const router = useRouter();
	const listId = useId();
	const dock = useRef<HTMLDivElement>(null);
	const pill = useRef<HTMLButtonElement>(null);
	const storeMode = useComposerStore((store) => store.mode);
	const pendingInsert = useComposerStore((store) => store.pendingInsert);
	const mode: DockMode = storeMode === "search" ? "search" : "post";
	const tabs = dockTabs(place);
	const replies = isReplyPlace(place);
	const scope = draftScope(place);
	const signedIn = viewer !== null;

	const [open, setOpen] = useState(false);
	const [query, setQuery] = useState("");
	const [panelClosed, setPanelClosed] = useState(false);
	const [activeIndex, setActiveIndex] = useState(-1);
	// Which list of choices is open, if any. It sits outside the dock, so the
	// dock must not fold while it is open.
	const choosing = useRef<string | null>(null);
	const [held, setHeld] = useState(false);
	const hold = (choice: string) => (on: boolean) => {
		if (on) {
			choosing.current = choice;
		} else if (choosing.current === choice) {
			choosing.current = null;
		}
		setHeld(choosing.current !== null);
	};

	const form = useComposeForm();
	const draft = useDockDraft({ form, replies, scope, viewer });
	const ownProjects = useOwnProjects(open && signedIn && !replies, projects);
	const keyboardCap = useKeyboardCap();
	const search = useQuickSearch(query, open && mode === "search");
	const rows = search.result ? searchRows(search.result) : [];
	const panelOpen =
		open &&
		mode === "search" &&
		!panelClosed &&
		search.q !== null &&
		(search.result !== null || search.error !== null);
	const chip = replyChip(place, draft.replyTo);
	const prompt = promptText(place, mode, signedIn);

	usePublishComposerContext(composerContextOf(place));

	// Leaving the page puts the next dock back on its first tab.
	useEffect(() => () => composerActions.setMode("post"), []);

	function openIn(next: DockMode) {
		composerActions.setMode(next);
		setPanelClosed(false);
		setOpen(true);
		focusField(dock.current);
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
		setOpen(true);
		focusField(dock.current);
	}, [pendingInsert, draft.ready, replaceText]);

	// The rail's Post button and the welcome banner, a reply button in the
	// thread, and "/" anywhere outside a field all bring the dock up.
	const latest = useRef({ draft, openIn, place, returnTo, router, viewer });
	latest.current = { draft, openIn, place, returnTo, router, viewer };
	useEffect(() => {
		const compose = () => latest.current.openIn("post");
		const reply = (event: Event) => {
			const { place: here, returnTo: back, viewer: who } = latest.current;
			if (!who) {
				latest.current.router.push(loginHref(back));
				return;
			}
			const request = replyRequestOf(event);
			const isDefault =
				request === null ||
				(here.kind === "post" && request.id === here.focused.id);
			latest.current.draft.setReplyTo(isDefault ? null : request);
			latest.current.openIn("post");
		};
		const slash = (event: globalThis.KeyboardEvent) => {
			if (
				event.key !== "/" ||
				event.metaKey ||
				event.ctrlKey ||
				event.altKey ||
				event.defaultPrevented ||
				isTypingTarget(event.target as HTMLElement | null)
			) {
				return;
			}
			event.preventDefault();
			const now = composerStore.getState().mode;
			latest.current.openIn(
				latest.current.viewer && now !== "search" ? "post" : "search"
			);
		};
		if (window.location.hash === `#${COMPOSE_ID}`) {
			compose();
		}
		window.addEventListener(COMPOSE_EVENT, compose);
		window.addEventListener(REPLY_EVENT, reply);
		window.addEventListener("keydown", slash);
		return () => {
			window.removeEventListener(COMPOSE_EVENT, compose);
			window.removeEventListener(REPLY_EVENT, reply);
			window.removeEventListener("keydown", slash);
		};
	}, []);

	// Escape folded the dock: the focus goes back to the pill.
	const refocusPill = useRef(false);
	useEffect(() => {
		if (!open && refocusPill.current) {
			refocusPill.current = false;
			pill.current?.focus();
		}
	}, [open]);

	function switchMode(next: DockMode) {
		if (next === mode) {
			return;
		}
		const carried = carryText({ from: mode, postText: form.draft.text, query });
		setQuery(carried.query);
		if (carried.postText !== null && viewer) {
			form.replaceText(carried.postText);
		}
		setActiveIndex(-1);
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
		event.preventDefault();
		switchMode(nextMode(tabs, mode, event.shiftKey ? -1 : 1));
		return true;
	}

	function cancel() {
		form.clear(true);
		draft.reset();
		setOpen(false);
	}

	async function send() {
		const to = replyPayload(place, draft.replyTo);
		const sent = await form.send(to ? { kind: "reply", to } : draft.target);
		if (!sent) {
			return;
		}
		draft.reset();
		setOpen(false);
		if (!to) {
			router.refresh();
		} else if (sent.post) {
			onSent?.(sent.post);
		}
	}

	function onDockKeyDown(event: KeyboardEvent<HTMLDivElement>) {
		if (
			event.key !== "Escape" ||
			event.defaultPrevented ||
			!(event.target instanceof Node && dock.current?.contains(event.target))
		) {
			return;
		}
		event.preventDefault();
		const step = escapeStep({
			chipRemovable: chip?.removable === true && mode === "post",
			expanded: open,
			panelOpen,
		});
		if (step === "panel") {
			setPanelClosed(true);
			setActiveIndex(-1);
		} else if (step === "chip") {
			draft.setReplyTo(null);
		} else if (step === "collapse") {
			refocusPill.current = true;
			setOpen(false);
		} else if (document.activeElement instanceof HTMLElement) {
			document.activeElement.blur();
		}
	}

	// Focus leaving the dock folds it back to the short pill when nothing is
	// written, searched for or being sent, and in Search folds the results, so
	// they do not hang over the page.
	const leave = useLeaveDock({
		box: dock,
		choosing,
		folds: signedIn,
		idle: isIdle({ form, mode, query }),
		onFold: () => setOpen(false),
		onLeave: () => {
			if (composerStore.getState().mode === "search") {
				setPanelClosed(true);
			}
		},
	});

	function onSearchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
		if (event.nativeEvent.isComposing || event.keyCode === 229) {
			return;
		}
		if (cycleOnTab(event, query.trim() === "")) {
			return;
		}
		if (event.key === "ArrowDown" || event.key === "ArrowUp") {
			event.preventDefault();
			setPanelClosed(false);
			setActiveIndex((index) =>
				stepRow(index, rows.length, event.key === "ArrowDown" ? 1 : -1)
			);
			return;
		}
		if (event.key === "Enter") {
			event.preventDefault();
			const row = panelOpen ? rows[activeIndex] : undefined;
			const href = row?.href ?? (search.q ? searchPageHref(search.q) : null);
			if (href) {
				setOpen(false);
				router.push(href);
			}
		}
	}

	const activeRow = panelOpen ? rows[activeIndex] : undefined;
	const signInHref = loginHref(returnTo);

	function postTab() {
		if (!viewer) {
			return (
				<SignInPanel listId={listId} prompt={prompt} signInHref={signInHref} />
			);
		}
		return (
			<PostPanel
				chip={chip}
				choices={
					replies
						? null
						: {
								projectId: draft.projectId,
								projects: ownProjects,
								setProjectId: draft.setProjectId,
								setType: draft.setType,
								type: draft.type,
							}
				}
				form={form}
				held={held}
				listId={listId}
				onCancel={cancel}
				onClearChip={() => {
					draft.setReplyTo(null);
					focusField(dock.current);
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

	function dockBody() {
		return open ? (
			<div
				className={cn(
					"flex flex-col gap-2 px-3.5 pt-2.5",
					// A visitor's dock keeps its own surface; a signed-in
					// person's sits in the shell that grows.
					!signedIn && [SURFACE, EASE, "rounded-3xl"],
					mode === "post"
						? "max-h-[50dvh] pb-3 md:max-h-[min(50vh,420px)]"
						: "pb-1.5"
				)}
				style={
					mode === "post" && keyboardCap !== null
						? { maxHeight: keyboardCap }
						: undefined
				}
			>
				<ModeRow
					actions={
						viewer && mode === "post" && !replies ? (
							<DraftBar
								draft={draft}
								form={form}
								onFocusBox={() => focusField(dock.current)}
								onFold={() => {
									refocusPill.current = true;
									setOpen(false);
								}}
								onHeldChange={hold("drafts")}
								signInHref={signInHref}
							/>
						) : null
					}
					active={mode}
					dockId={listId}
					onChoose={switchMode}
					tabs={tabs}
				/>
				{mode === "post" ? (
					postTab()
				) : (
					<SearchBox
						activeOptionId={
							activeRow ? searchOptionId(listId, activeRow) : undefined
						}
						expanded={panelOpen}
						listId={listId}
						onClear={() => {
							setQuery("");
							setActiveIndex(-1);
							focusField(dock.current);
						}}
						onKeyDown={onSearchKeyDown}
						onQuery={(value) => {
							setQuery(value);
							setPanelClosed(false);
							setActiveIndex(-1);
						}}
						query={query}
					/>
				)}
			</div>
		) : (
			<RestingPill
				draftLine={viewer ? postExcerpt(form.draft.markdown, 120) : ""}
				mode={mode}
				onOpen={() => openIn(mode)}
				pillRef={pill}
				prompt={prompt}
				signInHref={signInHref}
				viewer={viewer}
			/>
		);
	}

	return (
		<ReplyDock id="composer-dock">
			{/* biome-ignore lint/a11y/noStaticElementInteractions: Escape and focus leaving fold the dock; every control inside has its own keys */}
			{/* biome-ignore lint/a11y/noNoninteractiveElementInteractions: Escape and focus leaving fold the dock; every control inside has its own keys */}
			<div
				className={cn(
					"mx-auto w-full md:max-w-[640px]",
					// At rest only the short pill takes presses, not the room beside it.
					signedIn && !open && "pointer-events-none"
				)}
				id={place.kind === "feed" ? COMPOSE_ID : "reply"}
				onBlur={leave.onBlur}
				onKeyDown={onDockKeyDown}
				onPointerDownCapture={leave.onPointerDownCapture}
				ref={dock}
			>
				{panelOpen && (
					<SearchPanel
						activeIndex={activeIndex}
						error={search.error}
						listId={listId}
						loading={search.loading}
						onOpen={() => setOpen(false)}
						result={search.result}
						rows={rows}
					/>
				)}
				{signedIn ? (
					<DockShell open={open}>{dockBody()}</DockShell>
				) : (
					dockBody()
				)}
			</div>
		</ReplyDock>
	);
}
