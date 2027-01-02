"use client";

import { cn } from "@updatenight/ui/lib/utils";
import {
	Bold,
	Code,
	Heading2,
	Heading3,
	ImagePlus,
	Italic,
	Link2,
	List,
	ListOrdered,
	type LucideIcon,
	Quote,
} from "lucide-react";
import { toolButtonClass } from "@/src/components/community/composer-tool";
import { EmojiButton } from "@/src/components/emoji/emoji-button";
import {
	insertCode,
	insertEmoji,
	type LineStyle,
	type Selected,
	type TextEdit,
	toggleLines,
	toggleMark,
} from "@/src/lib/article-edits";
import { type ShortcutId, withKeys } from "@/src/lib/shortcuts/list";
import { useIsMac } from "@/src/lib/shortcuts/use-shortcuts";

export type EditText = (change: (selected: Selected) => TextEdit) => void;

interface Tool {
	icon: LucideIcon;
	keys?: ShortcutId;
	label: string;
	run: (selected: Selected) => TextEdit;
}

export const makeBold = (selected: Selected) =>
	toggleMark(selected, "**", "bold text");
export const makeItalic = (selected: Selected) =>
	toggleMark(selected, "*", "italic text");

const lines = (style: LineStyle) => (selected: Selected) =>
	toggleLines(selected, style);

const WORDS: Tool[] = [
	{ icon: Heading2, label: "Heading", run: lines("heading") },
	{ icon: Bold, keys: "article.bold", label: "Bold", run: makeBold },
	{ icon: Italic, keys: "article.italic", label: "Italic", run: makeItalic },
];

const BLOCKS: Tool[] = [
	{ icon: List, label: "Bulleted list", run: lines("bullets") },
	{ icon: ListOrdered, label: "Numbered list", run: lines("numbers") },
	{ icon: Quote, label: "Quote", run: lines("quote") },
	{ icon: Heading3, label: "Small heading", run: lines("small") },
	{ icon: Code, label: "Code", run: insertCode },
];

function ToolButton({
	icon: Icon,
	keys,
	label,
	onClick,
}: {
	icon: LucideIcon;
	keys?: ShortcutId;
	label: string;
	onClick: () => void;
}) {
	const mac = useIsMac();
	return (
		<button
			aria-label={label}
			className={cn(toolButtonClass(), "pointer-coarse:size-10")}
			onClick={onClick}
			// The words stay selected while a button is pressed.
			onMouseDown={(event) => event.preventDefault()}
			title={keys ? withKeys(label, keys, mac) : label}
			type="button"
		>
			<Icon aria-hidden="true" className="size-[17px]" />
		</button>
	);
}

/** The buttons above the text. On a narrow screen the row scrolls sideways. */
export function ArticleToolbar({
	edit,
	onBack,
	onLink,
	onPicture,
}: {
	edit: EditText;
	/** Puts the cursor back in the text. */
	onBack: () => void;
	onLink: () => void;
	onPicture: () => void;
}) {
	const button = (tool: Tool) => (
		<ToolButton
			icon={tool.icon}
			key={tool.label}
			keys={tool.keys}
			label={tool.label}
			onClick={() => edit(tool.run)}
		/>
	);
	return (
		<div
			aria-label="Text tools"
			className="flex w-fit max-w-full items-center gap-0.5 overflow-x-auto rounded-full bg-frame p-1"
			role="toolbar"
		>
			{WORDS.map(button)}
			<ToolButton
				icon={Link2}
				keys="article.link"
				label="Link"
				onClick={onLink}
			/>
			<ToolButton icon={ImagePlus} label="Picture" onClick={onPicture} />
			<EmojiButton
				className={cn(toolButtonClass(), "pointer-coarse:size-10")}
				iconClassName="size-[17px]"
				onBack={onBack}
				onInsert={(emoji) => edit((selected) => insertEmoji(selected, emoji))}
				side="bottom"
			/>
			{BLOCKS.map(button)}
		</div>
	);
}
