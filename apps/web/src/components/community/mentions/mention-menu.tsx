"use client";

import type { MentionPerson } from "@updatenight/types";
import { useIsPhone } from "@updatenight/ui/hooks/use-media-query";
import { cn } from "@updatenight/ui/lib/utils";
import {
	type PlateEditor,
	useEditorRef,
	useEditorSelector,
	useFocused,
} from "platejs/react";
import {
	type KeyboardEvent,
	useEffect,
	useId,
	useLayoutEffect,
	useState,
} from "react";
import { HoverBody } from "@/src/components/hover-cards/hover-bodies";
import { holdMentionKeys, mentionKeyAction } from "./mention-keys";
import { keepFocus, MentionList, optionId } from "./mention-list";
import { createPeopleSearch, NO_PEOPLE, stillFits } from "./mention-people";
import { type MentionPlace, placeList, samePlace } from "./mention-place";
import { insertMention, mentionTrigger, triggerKey } from "./mention-trigger";

/** Resting this long on a person shows their card beside the list. */
const CARD_WAIT_MS = 250;

/** People for what was typed after the @; none while that is null. */
function useMentionPeople(query: string | null) {
	const [state, setState] = useState(NO_PEOPLE);
	const [search] = useState(() => createPeopleSearch({ onChange: setState }));
	useEffect(() => {
		search.ask(query);
	}, [query, search]);
	useEffect(() => search.stop, [search]);
	return state;
}

/** Where the @ is on the screen; null while the page does not show it. */
function placeAtTrigger(
	editor: PlateEditor,
	phone: boolean
): MentionPlace | null {
	const trigger = mentionTrigger(editor);
	if (!trigger) {
		return null;
	}
	const { path, start } = trigger;
	try {
		const at = editor.api
			.toDOMRange({
				anchor: { offset: start, path },
				focus: { offset: start + 1, path },
			})
			?.getBoundingClientRect();
		if (!at || at.height === 0) {
			return null;
		}
		const { clientHeight, clientWidth } = document.documentElement;
		const view = window.visualViewport;
		const top = view?.offsetTop ?? 0;
		return placeList(
			at,
			{
				bottom: top + (view?.height ?? clientHeight),
				height: clientHeight,
				top,
				width: clientWidth,
			},
			phone
		);
	} catch {
		// The words on the page are one step behind the editor's own.
		return null;
	}
}

/**
 * The place of the list, measured once when the @ changes, and once per
 * drawn frame at most while the page scrolls or its size changes. A place
 * that stays the same draws nothing again.
 */
function usePlace(editor: PlateEditor, key: string, phone: boolean) {
	const [place, setPlace] = useState<MentionPlace | null>(null);
	useLayoutEffect(() => {
		if (!key) {
			setPlace(null);
			return;
		}
		let frame = 0;
		const measure = () => {
			frame = 0;
			const next = placeAtTrigger(editor, phone);
			setPlace((now) => (next === null || samePlace(now, next) ? now : next));
		};
		const later = () => {
			frame ||= requestAnimationFrame(measure);
		};
		measure();
		later();
		const quiet = { capture: true, passive: true };
		const view = window.visualViewport;
		window.addEventListener("scroll", later, quiet);
		window.addEventListener("resize", later);
		view?.addEventListener("resize", later);
		view?.addEventListener("scroll", later);
		return () => {
			cancelAnimationFrame(frame);
			window.removeEventListener("scroll", later, quiet);
			window.removeEventListener("resize", later);
			view?.removeEventListener("resize", later);
			view?.removeEventListener("scroll", later);
		};
	}, [editor, key, phone]);
	return key ? place : null;
}

/** Puts the list over everything else, in browsers that can. */
function showOnTop(element: HTMLElement | null): void {
	try {
		element?.showPopover?.();
	} catch {
		// It is on top already.
	}
}

/** Tells a screen reader which person the arrow keys are on. */
function useActiveOption(
	editor: PlateEditor,
	listId: string | null,
	handle: string | undefined
) {
	useEffect(() => {
		const box = listId ? editor.api.toDOMNode(editor) : null;
		if (!(box && listId)) {
			return;
		}
		box.setAttribute("aria-controls", listId);
		if (handle) {
			const id = optionId(listId, handle);
			box.setAttribute("aria-activedescendant", id);
			document.getElementById(id)?.scrollIntoView({ block: "nearest" });
		}
		return () => {
			box.removeAttribute("aria-controls");
			box.removeAttribute("aria-activedescendant");
		};
	}, [editor, handle, listId]);
}

function SideCard({
	handle,
	side,
}: {
	handle: string;
	side: "left" | "right";
}) {
	const [ready, setReady] = useState(false);
	useEffect(() => {
		const timer = setTimeout(() => setReady(true), CARD_WAIT_MS);
		return () => clearTimeout(timer);
	}, []);
	if (!ready) {
		return null;
	}
	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: a press on the card only leaves the cursor where it is
		// biome-ignore lint/a11y/noNoninteractiveElementInteractions: a press on the card only leaves the cursor where it is
		<div
			className={cn(
				"absolute pointer-coarse:hidden w-80 overflow-hidden rounded-3xl bg-popover text-popover-foreground text-sm shadow-lg ring-1 ring-foreground/5 dark:ring-foreground/10",
				side === "left" ? "right-[calc(100%+8px)]" : "left-[calc(100%+8px)]",
				"not-in-data-above:top-0 in-data-above:bottom-0"
			)}
			onMouseDown={keepFocus}
		>
			<HoverBody target={{ handle, type: "person" }} />
		</div>
	);
}

/** The words of an empty list. */
function noteFor(failed: boolean, query: string): string {
	if (failed) {
		return "People could not load. Keep typing to try again.";
	}
	return query
		? `No one found for “${query}”.`
		: "Type a name or handle to mention someone.";
}

/**
 * The @ list of the editor. Typing @ and a name lists people, best matches
 * first, with their picture, name, handle and who they are. Arrow keys move,
 * Enter or Tab picks, Esc closes. With a mouse, resting on a person shows
 * their card beside the list.
 *
 * Drawn by MentionPlugin inside the editor, where the focus can be read.
 */
export function MentionMenu() {
	const editor = useEditorRef();
	const focused = useFocused();
	const phone = useIsPhone();
	const id = useId();
	const typed = useEditorSelector(triggerKey, []);
	const [first, second, ...rest] = typed.split(":");
	const anchor = typed && `${first}:${second}`;
	const query = rest.join(":");
	const [closedAt, setClosedAt] = useState("");
	const open = Boolean(typed) && focused && closedAt !== anchor;
	const found = useMentionPeople(open ? query : null);
	const place = usePlace(editor, open ? typed : "", phone);
	const [active, setActive] = useState({ index: 0, moved: false, typed: "" });

	useEffect(() => {
		// An @ typed later in the same place opens the list again.
		if (!typed) {
			setClosedAt("");
		}
	}, [typed]);

	const waiting = found.loading;
	const people = open
		? found.people.filter((one) => !waiting || stillFits(one, query))
		: [];
	// A new letter starts at the top again.
	const at = active.typed === typed ? active.index : 0;
	const current = people[Math.min(at, people.length - 1)];
	const shown = open && place !== null;
	useActiveOption(editor, shown ? id : null, current?.handle);

	// The mouse tells this on every move: the same row again draws nothing.
	const move = (index: number) =>
		setActive((now) =>
			now.moved && now.index === index && now.typed === typed
				? now
				: { index, moved: true, typed }
		);
	const pick = (person: MentionPerson | undefined) => {
		if (!(person && insertMention(editor, person))) {
			return false;
		}
		editor.tf.focus();
		return true;
	};
	const onKey = (event: KeyboardEvent) => {
		const action = mentionKeyAction(event);
		if (action === "close") {
			setClosedAt(anchor);
			return true;
		}
		if (!action || people.length === 0) {
			return false;
		}
		if (action === "pick") {
			return pick(current);
		}
		const step = action === "down" ? 1 : -1;
		move((at + step + people.length) % people.length);
		return true;
	};
	useLayoutEffect(() => {
		if (shown) {
			return holdMentionKeys(editor, { onKey, onTab: () => pick(current) });
		}
	});

	if (!(open && place)) {
		return null;
	}
	const { card, maxHeight, ...box } = place;
	return (
		<div
			className="fixed z-50 m-0 overflow-visible border-0 bg-transparent p-0"
			data-above={box.bottom === undefined ? undefined : ""}
			popover="manual"
			ref={showOnTop}
			style={{ bottom: "auto", right: "auto", top: "auto", ...box }}
		>
			<MentionList
				activeHandle={current?.handle}
				id={id}
				maxHeight={maxHeight}
				note={noteFor(found.failed, query)}
				onHover={move}
				onPick={pick}
				people={people}
				waiting={waiting}
				wide={phone}
			/>
			{card && active.moved && active.typed === typed && current && (
				<SideCard handle={current.handle} key={current.handle} side={card} />
			)}
		</div>
	);
}
