"use client";

import type { MentionPerson, MentionSuggestions } from "@updatenight/types";
import { UserAvatar } from "@updatenight/ui/components/user-avatar";
import { useIsPhone } from "@updatenight/ui/hooks/use-media-query";
import { cn } from "@updatenight/ui/lib/utils";
import { useEditorRef, useEditorSelector, useFocused } from "platejs/react";
import {
	type CSSProperties,
	type KeyboardEvent,
	type RefObject,
	useEffect,
	useId,
	useLayoutEffect,
	useMemo,
	useState,
} from "react";
import { HoverBody } from "@/src/components/hover-cards/hover-bodies";
import { apiBase } from "@/src/lib/api-base";
import { insertMention, mentionTrigger } from "./mention-editor";

/** Typing this long without a key asks for people. */
const DEBOUNCE_MS = 120;
/** The list's width and the card's beside it, in pixels. */
const LIST_WIDTH = 288;
const CARD_WIDTH = 320;
/** Room the list needs under the cursor before it opens above instead. */
const ROOM_BELOW = 320;
const EDGE = 8;
const GAP = 6;

/** A key handler the editor runs first; true when the list took the key. */
export type MentionKeys = (event: KeyboardEvent<HTMLDivElement>) => boolean;

const answers = new Map<string, Promise<MentionPerson[]>>();

function loadPeople(q: string): Promise<MentionPerson[]> {
	let answer = answers.get(q);
	if (!answer) {
		answer = fetch(
			`${apiBase()}/api/community/mentions?q=${encodeURIComponent(q)}`,
			{ credentials: "include", signal: AbortSignal.timeout(8000) }
		)
			.then(async (response) => {
				if (!response.ok) {
					throw new Error(`mentions answered ${response.status}`);
				}
				return ((await response.json()) as MentionSuggestions).people;
			})
			.catch((error: unknown) => {
				answers.delete(q);
				throw error;
			});
		answers.set(q, answer);
	}
	return answer;
}

/** People for what was typed after the @, 120ms after the last key. */
function useMentionPeople(q: string | null) {
	const [state, setState] = useState<{
		failed: boolean;
		loading: boolean;
		people: MentionPerson[];
		q: string | null;
	}>({ failed: false, loading: false, people: [], q: null });
	useEffect(() => {
		if (q === null) {
			setState({ failed: false, loading: false, people: [], q: null });
			return;
		}
		let live = true;
		setState((current) => ({ ...current, failed: false, loading: true }));
		const timer = window.setTimeout(() => {
			loadPeople(q).then(
				(people) =>
					live && setState({ failed: false, loading: false, people, q }),
				() =>
					live &&
					setState((current) => ({ ...current, failed: true, loading: false }))
			);
		}, DEBOUNCE_MS);
		return () => {
			live = false;
			window.clearTimeout(timer);
		};
	}, [q]);
	return state;
}

/** Where the list goes: under the cursor, or above it near the bottom. */
function placeUnderCaret(phone: boolean): CSSProperties | null {
	const selection = window.getSelection();
	if (!selection || selection.rangeCount === 0) {
		return null;
	}
	const rect = selection.getRangeAt(0).getBoundingClientRect();
	if (rect.top === 0 && rect.left === 0 && rect.height === 0) {
		return null;
	}
	const height = window.visualViewport?.height ?? window.innerHeight;
	const vertical: CSSProperties =
		rect.bottom + ROOM_BELOW > height && rect.top > ROOM_BELOW
			? { bottom: window.innerHeight - rect.top + GAP }
			: { top: rect.bottom + GAP };
	if (phone) {
		return { ...vertical, left: EDGE, right: EDGE };
	}
	const left = Math.max(
		EDGE,
		Math.min(rect.left - 12, window.innerWidth - LIST_WIDTH - EDGE)
	);
	return { ...vertical, left };
}

/** Stops a press from taking the focus away from the editor. */
function keepFocus(event: MouseEvent): void {
	event.preventDefault();
}

/** A key typed while an IME is still putting a word together. */
function isComposing(event: KeyboardEvent<HTMLDivElement>): boolean {
	return event.nativeEvent.isComposing || event.keyCode === 229;
}

/** Enter or Tab with no other key held picks the person in the list. */
function isPickKey(event: KeyboardEvent<HTMLDivElement>): boolean {
	const plain = !(
		event.metaKey ||
		event.ctrlKey ||
		event.shiftKey ||
		event.altKey
	);
	return plain && (event.key === "Enter" || event.key === "Tab");
}

function hintOf(person: MentionPerson): string {
	if (person.hint) {
		return person.hint;
	}
	return person.accountType === "employer"
		? "Hiring on Update Night"
		: "Builder on Update Night";
}

function PersonRow({
	active,
	id,
	onHover,
	onPick,
	person,
}: {
	active: boolean;
	id: string;
	onHover: () => void;
	onPick: () => void;
	person: MentionPerson;
}) {
	return (
		// biome-ignore lint/a11y/useKeyWithClickEvents: the editor keeps the focus and takes the arrow keys, Enter and Tab for the list
		<div
			aria-selected={active}
			className={cn(
				"flex cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2",
				active && "bg-foreground/[0.06] dark:bg-foreground/10"
			)}
			id={id}
			onClick={onPick}
			// Keep the cursor in the editor while a person is picked.
			onMouseDown={(event) => event.preventDefault()}
			onMouseEnter={onHover}
			role="option"
			tabIndex={-1}
		>
			<UserAvatar
				className="size-9 shrink-0"
				image={person.image}
				name={person.displayName}
			/>
			<div className="min-w-0 flex-1">
				<div className="flex min-w-0 items-baseline gap-1.5">
					<span className="truncate font-semibold text-[14px] text-foreground">
						{person.displayName}
					</span>
					<span className="min-w-8 shrink-[9999] truncate text-[13px] text-foreground/45">
						@{person.handle}
					</span>
				</div>
				<p className="truncate text-[12.5px] text-foreground/60">
					{person.followed ? (
						<span className="font-medium text-foreground/75">Following · </span>
					) : null}
					{hintOf(person)}
				</p>
			</div>
		</div>
	);
}

/**
 * The @ list of the editor. Typing @ and a name lists people, best matches
 * first, with their picture, name, handle and who they are. Arrow keys move,
 * Enter or Tab picks, Esc closes. With a mouse, resting on a person shows
 * their card beside the list.
 */
export function MentionMenu({ keys }: { keys: RefObject<MentionKeys | null> }) {
	const editor = useEditorRef();
	const focused = useFocused();
	const phone = useIsPhone();
	const listId = useId();
	const triggerKey = useEditorSelector((current) => {
		const found = mentionTrigger(current);
		return found ? `${found.path.join(".")}:${found.start}:${found.query}` : "";
	}, []);
	const trigger = useMemo(
		() => (triggerKey ? mentionTrigger(editor) : null),
		[editor, triggerKey]
	);
	const anchor = trigger ? `${trigger.path.join(".")}:${trigger.start}` : null;
	const [dismissed, setDismissed] = useState<string | null>(null);
	const open = Boolean(trigger && focused && dismissed !== anchor);
	const { failed, loading, people, q } = useMentionPeople(
		open && trigger ? trigger.query : null
	);
	const [active, setActive] = useState(0);
	const [engaged, setEngaged] = useState(false);
	const [place, setPlace] = useState<CSSProperties | null>(null);

	// biome-ignore lint/correctness/useExhaustiveDependencies: a new query starts at the top
	useEffect(() => {
		setActive(0);
	}, [trigger?.query]);

	useEffect(() => {
		if (!open) {
			setEngaged(false);
		}
	}, [open]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: placed again as the cursor moves
	useLayoutEffect(() => {
		setPlace(open ? placeUnderCaret(phone) : null);
	}, [open, phone, triggerKey]);

	const shown = open && trigger ? people : [];
	const pick = (person: MentionPerson) => {
		if (!trigger) {
			return;
		}
		insertMention(editor, trigger, person);
		setDismissed(null);
	};

	keys.current = (event) => {
		if (!(open && trigger) || isComposing(event)) {
			return false;
		}
		if (event.key === "Escape") {
			event.preventDefault();
			event.stopPropagation();
			setDismissed(anchor);
			return true;
		}
		if (shown.length === 0) {
			return false;
		}
		if (event.key === "ArrowDown" || event.key === "ArrowUp") {
			event.preventDefault();
			const step = event.key === "ArrowDown" ? 1 : -1;
			setActive((current) => (current + step + shown.length) % shown.length);
			setEngaged(true);
			return true;
		}
		if (isPickKey(event)) {
			event.preventDefault();
			const person = shown[Math.min(active, shown.length - 1)];
			if (person) {
				pick(person);
			}
			return true;
		}
		return false;
	};

	if (!(open && trigger && place)) {
		return null;
	}
	const waiting = loading && q !== trigger.query;
	const current = shown[Math.min(active, shown.length - 1)];
	const cardOnLeft =
		typeof place.left === "number" &&
		place.left + LIST_WIDTH + CARD_WIDTH + EDGE * 2 > window.innerWidth;
	let empty: string | null = null;
	if (failed) {
		empty = "People could not load. Keep typing to try again.";
	} else if (!waiting && shown.length === 0) {
		empty = trigger.query
			? `No one found for “${trigger.query}”.`
			: "Type a name or handle to mention someone.";
	}

	return (
		<div
			className="fixed z-50 m-0 overflow-visible border-0 bg-transparent p-0"
			popover="manual"
			ref={(element) => {
				if (element && !element.matches(":popover-open")) {
					element.showPopover?.();
				}
			}}
			style={{ inset: "auto", ...place }}
		>
			<div
				aria-label="People to mention"
				className={cn(
					"max-h-[min(20rem,40dvh)] overflow-y-auto overscroll-contain rounded-2xl bg-popover p-1.5 text-popover-foreground shadow-lg ring-1 ring-foreground/5 dark:ring-foreground/10",
					!phone && "w-72"
				)}
				id={listId}
				role="listbox"
			>
				{waiting && shown.length === 0 && (
					<div
						aria-busy="true"
						className="flex animate-pulse items-center gap-2.5 px-2.5 py-2"
					>
						<div className="size-9 rounded-full bg-frame" />
						<div className="flex-1 space-y-1.5">
							<div className="h-3 w-28 rounded-full bg-frame" />
							<div className="h-2.5 w-40 rounded-full bg-frame" />
						</div>
					</div>
				)}
				{shown.map((person, index) => (
					<PersonRow
						active={index === active}
						id={`${listId}-${person.handle}`}
						key={person.handle}
						onHover={() => {
							setActive(index);
							setEngaged(true);
						}}
						onPick={() => pick(person)}
						person={person}
					/>
				))}
				{empty && (
					<p className="px-2.5 py-2 text-[13px] text-foreground/55">{empty}</p>
				)}
			</div>
			{!phone && engaged && current && (
				<div
					className={cn(
						"absolute top-0 pointer-coarse:hidden w-80 overflow-hidden rounded-3xl bg-popover text-popover-foreground text-sm shadow-lg ring-1 ring-foreground/5 dark:ring-foreground/10",
						cardOnLeft ? "right-[calc(100%+8px)]" : "left-[calc(100%+8px)]"
					)}
					// Keeps the editor's focus while a link on the card is clicked.
					ref={(element) => element?.addEventListener("mousedown", keepFocus)}
				>
					<HoverBody
						key={current.handle}
						target={{ handle: current.handle, type: "person" }}
					/>
				</div>
			)}
		</div>
	);
}
