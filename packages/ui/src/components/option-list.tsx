"use client";

import {
	findOptions,
	moveOption,
	optionByLetters,
	type SelectOption,
} from "@updatenight/ui/lib/option-search";
import { cn } from "@updatenight/ui/lib/utils";
import { CheckIcon, SearchIcon } from "lucide-react";
import {
	type KeyboardEvent,
	type RefObject,
	useId,
	useLayoutEffect,
	useRef,
	useState,
} from "react";

/** Letters typed within this time count as one word. */
const TYPING_MS = 700;

const SIDEWAYS = new Set(["ArrowLeft", "ArrowRight"]);
/** In a search field these move the caret, not the list. */
const CARET_KEYS = new Set(["ArrowLeft", "ArrowRight", "End", "Home"]);

/** True while an input method (Chinese, Japanese) is still composing. */
function isComposing(event: KeyboardEvent): boolean {
	return event.nativeEvent.isComposing || event.keyCode === 229;
}

/** What a key does in the list; null leaves it to the browser. */
function keyUse(
	key: string,
	{ horizontal, typing }: { horizontal: boolean; typing: boolean }
): "letter" | "move" | "pick" | null {
	if (key === "Enter" || (key === " " && !typing)) {
		return "pick";
	}
	if (key.length === 1) {
		return typing ? null : "letter";
	}
	if (typing) {
		return CARET_KEYS.has(key) ? null : "move";
	}
	return SIDEWAYS.has(key) && !horizontal ? null : "move";
}

/** The box that scrolls an item: the list, or the phone drawer's body. */
function scrollerOf(item: HTMLElement): HTMLElement | null {
	let box = item.parentElement;
	while (box && box !== document.body) {
		const { overflowX, overflowY } = getComputedStyle(box);
		if (
			(box.scrollHeight > box.clientHeight && overflowY === "auto") ||
			(box.scrollWidth > box.clientWidth && overflowX === "auto")
		) {
			return box;
		}
		box = box.parentElement;
	}
	return null;
}

/**
 * Brings an item into view inside its own box only: scrollIntoView would
 * also move the page under a popover that is not in its place yet.
 */
function showItem(item: HTMLElement, where: "center" | "nearest") {
	const box = scrollerOf(item);
	if (!box) {
		return;
	}
	const outer = box.getBoundingClientRect();
	const inner = item.getBoundingClientRect();
	const shift = (start: number, end: number) => {
		if (where === "center") {
			return (start + end) / 2;
		}
		if (start < 0) {
			return start;
		}
		return Math.max(end, 0);
	};
	box.scrollTop += shift(inner.top - outer.top, inner.bottom - outer.bottom);
	box.scrollLeft += shift(inner.left - outer.left, inner.right - outer.right);
}

/**
 * A list of choices to pick one from, with the keyboard, a mouse or a finger.
 * One element keeps the focus (the search field, or the list itself) and
 * points at the choice the keys are on.
 */
export function OptionList<T extends string>({
	className,
	horizontal = false,
	id,
	label,
	listRef,
	onPick,
	options,
	search = false,
	searchRef,
	value,
}: {
	className?: string;
	/** Draws the choices in a row that scrolls sideways. */
	horizontal?: boolean;
	id?: string;
	/** What a screen reader calls the list. */
	label: string;
	listRef?: RefObject<HTMLDivElement | null>;
	onPick: (value: T) => void;
	options: readonly SelectOption<T>[];
	/** Shows a search field above the list. */
	search?: boolean;
	searchRef?: RefObject<HTMLInputElement | null>;
	value?: string;
}) {
	const ownId = useId();
	const listId = id ?? ownId;
	const ownList = useRef<HTMLDivElement>(null);
	const list = listRef ?? ownList;
	const typed = useRef({ at: 0, text: "" });
	const [query, setQuery] = useState("");
	const shown = search ? findOptions(options, query) : options;
	const [active, setActive] = useState(() =>
		options.findIndex((option) => option.value === value)
	);
	// A value set elsewhere (a typed time) takes the keys with it.
	const [known, setKnown] = useState(value);
	if (known !== value) {
		setKnown(value);
		setActive(shown.findIndex((option) => option.value === value));
	}

	const showAt = (at: number, where: "center" | "nearest") => {
		const item = list.current?.querySelector<HTMLElement>(
			`[data-index="${at}"]`
		);
		if (item) {
			showItem(item, where);
		}
	};
	// Opens with the picked choice in the middle, and keeps it in view.
	const opened = useRef(false);
	useLayoutEffect(() => {
		const item = list.current?.querySelector<HTMLElement>(
			`[data-value="${CSS.escape(value ?? "")}"]`
		);
		if (item) {
			showItem(item, opened.current ? "nearest" : "center");
		}
		opened.current = true;
	}, [list, value]);

	const moveTo = (at: number) => {
		setActive(at);
		showAt(at, "nearest");
	};

	const onLetter = (letter: string) => {
		const now = Date.now();
		const { at, text } = typed.current;
		const word = now - at < TYPING_MS ? text + letter : letter;
		typed.current = { at: now, text: word };
		const next = optionByLetters(shown, active, word);
		if (next !== null) {
			moveTo(next);
		}
	};

	const pickAt = (at: number) => {
		const option = shown[at];
		if (option && !option.disabled) {
			onPick(option.value);
		}
	};

	const onKeyDown = (event: KeyboardEvent<HTMLElement>, typing: boolean) => {
		if (isComposing(event) || event.altKey || event.ctrlKey || event.metaKey) {
			return;
		}
		const { key } = event;
		const use = keyUse(key, { horizontal, typing });
		const next = use === "move" ? moveOption(shown, active, key) : null;
		if (use === null || (use === "move" && next === null)) {
			return;
		}
		// Handled here: a dialog or form around the list must not act on it.
		event.preventDefault();
		event.stopPropagation();
		if (use === "letter") {
			onLetter(key);
		} else if (next === null) {
			pickAt(active);
		} else {
			moveTo(next);
		}
	};

	const activeId = shown[active] ? `${listId}-${active}` : undefined;

	return (
		<div
			className={cn("flex min-h-0 min-w-0 flex-col", className)}
			data-slot="option-list"
		>
			{search ? (
				<div className="flex shrink-0 items-center gap-2 border-border/60 border-b px-4 max-sm:mx-5 max-sm:mb-1 max-sm:rounded-3xl max-sm:border-0 max-sm:bg-input/50">
					<SearchIcon
						aria-hidden="true"
						className="size-4 shrink-0 text-muted-foreground"
					/>
					<input
						aria-activedescendant={activeId}
						aria-autocomplete="list"
						aria-controls={listId}
						aria-expanded="true"
						aria-label={`Search ${label}`}
						autoCapitalize="off"
						autoComplete="off"
						autoCorrect="off"
						className="h-10 w-full min-w-0 bg-transparent text-base outline-none placeholder:text-muted-foreground md:text-sm"
						onChange={(event) => {
							event.stopPropagation();
							setQuery(event.target.value);
							setActive(
								findOptions(options, event.target.value).findIndex(
									(option) => !option.disabled
								)
							);
							list.current?.scrollTo({ top: 0 });
						}}
						onKeyDown={(event) => onKeyDown(event, true)}
						placeholder="Search"
						ref={searchRef}
						role="combobox"
						spellCheck={false}
						type="text"
						value={query}
					/>
				</div>
			) : null}
			<div
				aria-activedescendant={activeId}
				aria-label={label}
				aria-orientation={horizontal ? "horizontal" : "vertical"}
				className={cn(
					"flex min-h-0 gap-0.5 overscroll-contain outline-none",
					horizontal
						? "overflow-x-auto p-1 [scrollbar-width:none]"
						: "flex-1 flex-col p-1.5 max-sm:px-3 sm:max-h-72",
					!horizontal && (search ? "overflow-y-auto" : "sm:overflow-y-auto")
				)}
				id={listId}
				onKeyDown={(event) => onKeyDown(event, false)}
				ref={list}
				role="listbox"
				tabIndex={search ? -1 : 0}
			>
				{shown.map((option, at) => {
					const picked = option.value === value;
					return (
						<button
							aria-disabled={option.disabled || undefined}
							aria-selected={picked}
							className={cn(
								"relative flex shrink-0 select-none items-center rounded-2xl text-left font-medium text-sm outline-none aria-disabled:opacity-50",
								horizontal
									? "h-10 px-3 tabular-nums aria-selected:bg-primary aria-selected:text-primary-foreground"
									: "min-h-9 w-full py-2 pr-9 pl-3 max-sm:min-h-12 max-sm:text-base",
								at === active && !(horizontal && picked) && "bg-foreground/10"
							)}
							data-index={at}
							data-slot="option"
							data-value={option.value}
							id={`${listId}-${at}`}
							key={option.value}
							onClick={() => {
								if (!option.disabled) {
									setActive(at);
									onPick(option.value);
								}
							}}
							// The list or the search field keeps the focus.
							onMouseDown={(event) => event.preventDefault()}
							onMouseMove={() => {
								if (at !== active && !option.disabled) {
									setActive(at);
								}
							}}
							role="option"
							tabIndex={-1}
							type="button"
						>
							<span className="min-w-0 break-words">{option.label}</span>
							{picked && !horizontal ? (
								<CheckIcon
									aria-hidden="true"
									className="absolute right-3 size-4"
								/>
							) : null}
						</button>
					);
				})}
			</div>
			{shown.length === 0 ? (
				<p
					className="px-4 py-6 text-center text-muted-foreground"
					role="status"
				>
					Nothing found
				</p>
			) : null}
		</div>
	);
}
