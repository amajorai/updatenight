"use client";

import {
	BlockquoteRules,
	BoldRules,
	ItalicRules,
	StrikethroughRules,
} from "@platejs/basic-nodes";
import {
	BlockquotePlugin,
	BoldPlugin,
	ItalicPlugin,
	StrikethroughPlugin,
} from "@platejs/basic-nodes/react";
import { BulletedListRules, OrderedListRules } from "@platejs/list-classic";
import {
	BulletedListPlugin,
	ListPlugin,
	NumberedListPlugin,
} from "@platejs/list-classic/react";
import { cn } from "@updatenight/ui/lib/utils";
import {
	Bold,
	Italic,
	List,
	ListOrdered,
	type LucideIcon,
	Strikethrough,
	TextQuote,
} from "lucide-react";
import type { Value } from "platejs";
import {
	Plate,
	PlateContent,
	type PlateEditor,
	useEditorRef,
	useEditorSelector,
	usePlateEditor,
} from "platejs/react";
import type {
	ClipboardEvent,
	KeyboardEvent,
	MouseEvent,
	ReactNode,
} from "react";
import { useCallback, useEffect, useRef } from "react";
import {
	fromPostMarkdown,
	type RichNode,
	toPlainText,
	toPostMarkdown,
} from "@/src/lib/post-markdown";
import { toolButtonClass } from "./composer-tool";
import { MentionPlugin } from "./mentions/mention-editor";
import { pastedCells, wordsOnly } from "./paste-cells";
import { POST_TEXT } from "./post-body";
import { pastedPhotos } from "./post-photos/photo-rules";

/** What the composer needs to know about the words in the editor. */
export interface PostDraft {
	/** The post as it is saved. */
	markdown: string;
	/** The same words without styling, to find the hashtags. */
	text: string;
}

interface Tool {
	icon: LucideIcon;
	isOn: (editor: PlateEditor) => boolean;
	label: string;
	run: (editor: PlateEditor) => void;
}

const hasMark = (editor: PlateEditor, mark: string) =>
	Boolean((editor.api.marks() as Record<string, unknown> | null)?.[mark]);

const inBlock = (editor: PlateEditor, type: string) =>
	editor.api.some({ match: { type } });

const TOOLS: Tool[] = [
	{
		icon: Bold,
		isOn: (editor) => hasMark(editor, "bold"),
		label: "Bold",
		run: (editor) => editor.tf.toggleMark("bold"),
	},
	{
		icon: Italic,
		isOn: (editor) => hasMark(editor, "italic"),
		label: "Italic",
		run: (editor) => editor.tf.toggleMark("italic"),
	},
	{
		icon: Strikethrough,
		isOn: (editor) => hasMark(editor, "strikethrough"),
		label: "Strikethrough",
		run: (editor) => editor.tf.toggleMark("strikethrough"),
	},
	{
		icon: List,
		isOn: (editor) => inBlock(editor, "ul"),
		label: "Bulleted list",
		run: (editor) => editor.getTransforms(BulletedListPlugin).ul.toggle(),
	},
	{
		icon: ListOrdered,
		isOn: (editor) => inBlock(editor, "ol"),
		label: "Numbered list",
		run: (editor) => editor.getTransforms(NumberedListPlugin).ol.toggle(),
	},
	{
		icon: TextQuote,
		isOn: (editor) => inBlock(editor, "blockquote"),
		label: "Quote",
		run: (editor) => editor.getTransforms(BlockquotePlugin).blockquote.toggle(),
	},
];

/**
 * Shown only while the editor has focus, or while a list of choices opened
 * from the row is up (`data-held`). Out of the layout when idle, so a
 * blurred composer with text has no empty row; it fades in on focus.
 */
const WHILE_WRITING =
	"hidden items-center opacity-0 transition-[opacity,display] transition-discrete duration-200 ease-out group-focus-within/editor:flex group-focus-within/editor:opacity-100 group-data-held/editor:flex group-data-held/editor:opacity-100 motion-reduce:transition-none group-focus-within/editor:starting:opacity-0";

/**
 * Keeps the cursor in the text while a control of the row is pressed, and with
 * it the selection. Safari gives a pressed button no focus, so without this the
 * row would fold under the pointer and the press would be lost. A list opened
 * from the row reaches here too, though it is not in it: its search needs the
 * focus.
 */
function keepFocus(event: MouseEvent) {
	if (
		event.target instanceof Node &&
		event.currentTarget.contains(event.target)
	) {
		event.preventDefault();
	}
}

function ToolButton({ tool }: { tool: Tool }) {
	const editor = useEditorRef();
	const on = useEditorSelector((current) => tool.isOn(current), [tool]);
	return (
		<button
			aria-label={tool.label}
			aria-pressed={on}
			className={toolButtonClass(on)}
			onClick={() => {
				tool.run(editor);
				editor.tf.focus();
			}}
			title={tool.label}
			type="button"
		>
			<tool.icon aria-hidden="true" className="size-4" />
		</button>
	);
}

/**
 * The editor of the composer, built on Plate. The words sit straight on the
 * card with no box of their own. The row under them stays folded until the
 * editor has focus or holds text, so an idle composer is one quiet line.
 * Typing Markdown works too: **bold**, _italic_, "- " for a list, "> " for a
 * quote. Typing @ lists people to mention.
 */
export default function PostEditor({
	actions,
	autoFocus = false,
	bodyClassName,
	className,
	extras,
	held = false,
	initialMarkdown = "",
	label,
	media,
	onChange,
	onKeyDown,
	onPasteFiles,
	onSubmit,
	onTyped,
	open,
	placeholder,
	tools,
}: {
	/** Buttons at the right end of the row, such as Post. */
	actions: ReactNode;
	/** Puts the cursor at the end of the words once the editor is up. */
	autoFocus?: boolean;
	/** The box around the words and media, as when it scrolls on its own. */
	bodyClassName?: string;
	/** The editor's own box, around the words and the row under them. */
	className?: string;
	/** Choices next to the styling tools, such as the kind of post. */
	extras?: ReactNode;
	/** Keeps the row up while focus is away in a list opened from it. */
	held?: boolean;
	/** The words the editor starts with, as a post's Markdown. */
	initialMarkdown?: string;
	label: string;
	/** Shown under the words at all times, such as the photos of the post. */
	media?: ReactNode;
	onChange: (draft: PostDraft) => void;
	/** Runs first on a key in the words; preventDefault stops the editor's own. */
	onKeyDown?: (event: KeyboardEvent<HTMLDivElement>) => void;
	/** Files pasted into the text, such as a screenshot. */
	onPasteFiles?: (files: File[]) => void;
	/** Ctrl or Cmd with Enter. */
	onSubmit: () => void;
	/** Brings the cursor in view after a letter, in place of the editor's own. */
	onTyped?: () => void;
	/** Keeps the row unfolded, as when the editor holds text. */
	open: boolean;
	placeholder: string;
	/** Buttons after the styling tools, such as Add photos. */
	tools?: ReactNode;
}) {
	const editor = usePlateEditor({
		// Plate would draw each paragraph again after every letter, to light up the
		// place of a jump. The site has no such jumps, and letters that come very
		// fast would pile those updates up until React stops (#709).
		navigationFeedback: false,
		value: initialMarkdown
			? (fromPostMarkdown(initialMarkdown, { mentions: true }) as Value)
			: undefined,
		plugins: [
			BoldPlugin.configure({
				inputRules: [
					BoldRules.markdown({ variant: "*" }),
					BoldRules.markdown({ variant: "_" }),
				],
			}),
			ItalicPlugin.configure({
				inputRules: [
					ItalicRules.markdown({ variant: "*" }),
					ItalicRules.markdown({ variant: "_" }),
				],
			}),
			StrikethroughPlugin.configure({
				inputRules: [StrikethroughRules.markdown()],
			}),
			BlockquotePlugin.configure({
				inputRules: [BlockquoteRules.markdown()],
			}),
			ListPlugin,
			BulletedListPlugin.configure({
				inputRules: [
					BulletedListRules.markdown({ variant: "-" }),
					BulletedListRules.markdown({ variant: "*" }),
				],
			}),
			NumberedListPlugin.configure({
				inputRules: [OrderedListRules.markdown({ variant: "." })],
			}),
			MentionPlugin,
		],
	});

	// Plate keeps its handlers in a store, and a new function on every render
	// rewires the editor. So the handler stays the same function, reads the
	// latest props through a ref, and only tells the composer when the words
	// really changed.
	const latest = useRef({ onChange, onKeyDown, onPasteFiles, onSubmit });
	latest.current = { onChange, onKeyDown, onPasteFiles, onSubmit };
	const lastDraft = useRef<PostDraft | null>(null);
	const handleValueChange = useCallback(({ value }: { value: unknown }) => {
		const nodes = value as RichNode[];
		const draft = { markdown: toPostMarkdown(nodes), text: toPlainText(nodes) };
		if (
			draft.markdown === lastDraft.current?.markdown &&
			draft.text === lastDraft.current.text
		) {
			return;
		}
		lastDraft.current = draft;
		latest.current.onChange(draft);
	}, []);

	useEffect(() => {
		if (autoFocus) {
			editor.tf.focus({ edge: "endEditor" });
		}
	}, [autoFocus, editor]);

	function submitOnModEnter(event: KeyboardEvent<HTMLDivElement>) {
		latest.current.onKeyDown?.(event);
		if (event.defaultPrevented) {
			return;
		}
		if (event.nativeEvent.isComposing || event.keyCode === 229) {
			return;
		}
		if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
			event.preventDefault();
			latest.current.onSubmit();
		}
	}

	// A pasted photo goes to the composer; the editor itself only takes text.
	// Returning true tells Plate, and through it Slate, that the paste is
	// handled, so neither inserts anything of its own.
	function takePaste(event: ClipboardEvent<HTMLDivElement>): boolean {
		const take = latest.current.onPasteFiles;
		const files = pastedPhotos(event.clipboardData);
		if (take && files.length > 0) {
			event.preventDefault();
			take(files);
			return true;
		}
		const cells = pastedCells(event.clipboardData);
		if (cells === null) {
			return false;
		}
		event.preventDefault();
		editor.tf.insertData(wordsOnly(cells));
		return true;
	}

	return (
		<Plate editor={editor} onValueChange={handleValueChange}>
			<div
				className={cn("group/editor", className)}
				data-held={held || undefined}
			>
				<div className={bodyClassName}>
					<PlateContent
						aria-label={label}
						className={cn(
							POST_TEXT,
							"min-h-7 break-words py-0.5 text-foreground outline-none"
						)}
						onKeyDown={submitOnModEnter}
						onPaste={takePaste}
						placeholder={placeholder}
						scrollSelectionIntoView={onTyped && (() => onTyped())}
					/>
					{media}
				</div>
				<div
					className={cn(
						"grid shrink-0 transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none",
						open || held
							? "grid-rows-[1fr]"
							: "grid-rows-[0fr] group-focus-within/editor:grid-rows-[1fr]"
					)}
				>
					{/* The negative margin leaves room for the focus rings. */}
					<div className="-mx-1 -mb-1 min-h-0 overflow-hidden px-1 pb-1">
						<div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 pt-2">
							{/* On a phone the tools take a row of their own, and the
							    choices share the next one with Post. */}
							{/* biome-ignore lint/a11y/noStaticElementInteractions: only keeps the focus where it is, the controls inside do the work */}
							{/* biome-ignore lint/a11y/noNoninteractiveElementInteractions: only keeps the focus where it is, the controls inside do the work */}
							<div
								className={cn(WHILE_WRITING, "-ml-2 w-full gap-0.5 sm:w-auto")}
								onMouseDown={keepFocus}
							>
								{TOOLS.map((tool) => (
									<ToolButton key={tool.label} tool={tool} />
								))}
								{tools}
							</div>
							{extras && (
								// Starts at its own width, so on a phone it moves under the
								// tools instead of squeezing into what is left of their row.
								// biome-ignore lint/a11y/noStaticElementInteractions: only keeps the focus where it is, the controls inside do the work
								// biome-ignore lint/a11y/noNoninteractiveElementInteractions: only keeps the focus where it is, the controls inside do the work
								<div
									className={cn(
										WHILE_WRITING,
										"min-w-0 flex-auto flex-wrap gap-1.5"
									)}
									onMouseDown={keepFocus}
								>
									{extras}
								</div>
							)}
							<div className="ml-auto flex shrink-0 items-center gap-2">
								{actions}
							</div>
						</div>
					</div>
				</div>
			</div>
		</Plate>
	);
}
