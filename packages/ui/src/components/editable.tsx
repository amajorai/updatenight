"use client";

import { cn } from "@updatenight/ui/lib/utils";
import {
	type KeyboardEvent,
	useCallback,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { toast } from "sonner";

/**
 * Names that change in place: the text turns into a field of the same size
 * at the same spot, and back.
 *
 * `Editable` is the whole thing: a click starts. Where more than the text
 * starts it, `useEditable` keeps the state for an `EditableText`. Where a
 * click already opens something, its `opener` goes on that button or link
 * (F2 starts), `start` on the row's Rename, and `EditableField` takes the
 * place of the text. A field can not live inside a button or a
 * link, so such a row is a plain box while `editing`.
 */

const NOT_SAVED = "The name could not be saved. Try again.";
/** keyCode of a key that belongs to an input method, such as Pinyin. */
const IME_KEY_CODE = 229;
const LINE_BREAKS = /\s*[\r\n]+\s*/g;
/** Keeps the line of an empty name as tall as one with words. */
const EMPTY_LINE = "\u200b";

interface PressedKey {
	isComposing: boolean;
	key: string;
	keyCode: number;
}

/**
 * What a key does to a name that is being edited. While an input method is
 * open the key is its own: its Enter picks a word, its Escape drops one.
 */
export function editKey({
	isComposing,
	key,
	keyCode,
}: PressedKey): "cancel" | "compose" | "save" | null {
	if (isComposing || keyCode === IME_KEY_CODE) {
		return "compose";
	}
	if (key === "Enter") {
		return "save";
	}
	return key === "Escape" ? "cancel" : null;
}

/** What is left to do with a typed name: save it, refuse it or nothing. */
export function typedName(
	typed: string,
	old: string
): { name: string; step: "nothing" | "refuse" | "save" } {
	const name = typed.replace(LINE_BREAKS, " ").trim();
	if (!name) {
		// Something without a name yet may stay so.
		return { name: old, step: old.trim() ? "refuse" : "nothing" };
	}
	return { name, step: name === old.trim() ? "nothing" : "save" };
}

export interface EditableOptions {
	/** What the text is, such as "Folder name". Names the field. */
	label: string;
	maxLength: number;
	/**
	 * Saves the new name. Answers true when it is saved, or why it is not,
	 * which is shown. False: not saved, and the person was told already.
	 */
	onSave: (name: string) => Promise<boolean | string>;
	value: string;
}

/** The state of one name that can change in place. */
export function useEditable({
	label,
	maxLength,
	onSave,
	value,
}: EditableOptions) {
	const [editing, setEditing] = useState(false);
	const [saving, setSaving] = useState(false);
	// The new name, shown until `value` brings what was saved.
	const [renamed, setRenamed] = useState<{ from: string; to: string } | null>(
		null
	);
	if (renamed && !saving && value !== renamed.from) {
		setRenamed(null);
	}
	const shown = renamed ? renamed.to : value;
	// Enter takes the field away, which also is a click outside of it.
	const open = useRef(false);
	const focusOpener = useRef(false);

	const start = () => {
		if (!saving) {
			open.current = true;
			setEditing(true);
		}
	};

	/** Ends the editing; null puts the old name back. */
	const end = async (typed: string | null, byKey: boolean) => {
		if (!open.current) {
			return;
		}
		open.current = false;
		focusOpener.current = byKey;
		setEditing(false);
		if (typed === null) {
			return;
		}
		const { name, step } = typedName(typed, shown);
		if (step === "refuse") {
			toast.error(`${label} can't be empty.`);
		}
		if (step !== "save") {
			return;
		}
		const before = renamed;
		setRenamed({ from: value, to: name });
		setSaving(true);
		const saved = await onSave(name).catch(() => NOT_SAVED);
		setSaving(false);
		if (saved !== true) {
			setRenamed(before);
			if (saved) {
				toast.error(saved);
			}
		}
	};

	// Back from a key, the focus returns to what was edited.
	const openerRef = useCallback((node: HTMLElement | null) => {
		if (node && focusOpener.current) {
			focusOpener.current = false;
			node.focus({ preventScroll: true });
		}
	}, []);

	return {
		editing,
		end,
		label,
		maxLength,
		/** For the button or the link that holds the name. */
		opener: {
			"aria-keyshortcuts": "F2",
			onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
				if (event.key === "F2") {
					event.preventDefault();
					event.stopPropagation();
					start();
				}
			},
			ref: openerRef,
		},
		saving,
		shown,
		start,
	};
}

export type EditableState = ReturnType<typeof useEditable>;

// The words of the field stay where the text was: the box around it takes
// the size from a hidden copy of the words, and the field lies over it with
// its padding outside. Phones zoom into a field under 16px, so small names
// grow to that there. One pixel more on the right keeps the cursor in sight.
const BOX =
	"relative block [font-size:1em] [line-height:inherit] max-sm:[font-size:max(16px,1em)]";
const FIELD =
	"absolute -top-1 -left-1.5 m-0 block h-[calc(100%+0.5rem)] w-[calc(100%+0.75rem)] select-text rounded-md border-0 bg-current/10 py-1 pr-[5px] pl-1.5 text-inherit outline-none [font:inherit] [letter-spacing:inherit] [text-align:inherit]";

/** The field of a name, in the place of its text. All of it is selected. */
export function EditableField({
	className,
	edit,
	multiline = false,
}: {
	/** Look and size of the text it stands in for. */
	className?: string;
	edit: EditableState;
	/** For a text that wraps over more lines; it stays one paragraph. */
	multiline?: boolean;
}) {
	const [text, setText] = useState(edit.shown);
	const field = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);

	useLayoutEffect(() => {
		const node = field.current;
		node?.focus();
		node?.select();
	}, []);

	const shared = {
		"aria-label": edit.label,
		autoComplete: "off",
		enterKeyHint: "done",
		maxLength: edit.maxLength,
		onBlur: (event: { currentTarget: Element }) => {
			// The window lost the focus, not the field: keep editing.
			if (document.activeElement !== event.currentTarget) {
				edit.end(text, false);
			}
		},
		onChange: (event: { target: { value: string } }) =>
			setText(event.target.value.replace(LINE_BREAKS, " ")),
		onKeyDown: (
			event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>
		) => {
			const action = editKey({
				isComposing: event.nativeEvent.isComposing,
				key: event.key,
				keyCode: event.keyCode,
			});
			if (!action) {
				return;
			}
			// Escape would also close the panel or the chat around it.
			event.stopPropagation();
			if (action !== "compose") {
				event.preventDefault();
				edit.end(action === "save" ? text : null, true);
			}
		},
		ref: (node: HTMLInputElement | HTMLTextAreaElement | null) => {
			field.current = node;
		},
		value: text,
	} as const;

	return (
		<span className={cn("block min-w-0", className)} data-slot="editable-field">
			<span className={BOX}>
				<span
					aria-hidden="true"
					className={cn(
						"invisible block",
						!text && "min-w-8",
						multiline
							? "whitespace-pre-wrap text-wrap break-words"
							: "overflow-hidden whitespace-pre"
					)}
				>
					{text || EMPTY_LINE}
				</span>
				{multiline ? (
					<textarea
						{...shared}
						className={cn(FIELD, "resize-none overflow-hidden break-words")}
						rows={1}
					/>
				) : (
					<input {...shared} className={FIELD} type="text" />
				)}
			</span>
		</span>
	);
}

interface TextLook {
	/** Look and size of the text. */
	className?: string;
	/** For a text that wraps over more lines; it stays one paragraph. */
	multiline?: boolean;
}

/** A name that a click, Enter or F2 turns into a field. */
export function Editable({
	className,
	multiline,
	...options
}: EditableOptions & TextLook) {
	const edit = useEditable(options);
	return (
		<EditableText className={className} edit={edit} multiline={multiline} />
	);
}

/** `Editable` for a name that a menu starts too, with its state from there. */
export function EditableText({
	className,
	edit,
	multiline = false,
}: TextLook & { edit: EditableState }) {
	if (edit.editing) {
		return (
			<EditableField className={className} edit={edit} multiline={multiline} />
		);
	}
	return (
		<button
			{...edit.opener}
			aria-busy={edit.saving}
			className={cn(
				"block w-fit min-w-0 max-w-full cursor-text rounded-[3px] text-start outline-none transition-colors hover:bg-foreground/5 hover:ring-4 hover:ring-foreground/5 focus-visible:ring-2 focus-visible:ring-ring",
				multiline ? "text-wrap break-words" : "truncate",
				className
			)}
			data-slot="editable"
			onClick={edit.start}
			title="Rename"
			type="button"
		>
			{edit.shown}
		</button>
	);
}
