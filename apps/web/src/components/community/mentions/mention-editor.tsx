"use client";

import { cn } from "@updatenight/ui/lib/utils";
import type { Descendant } from "platejs";
import {
	createPlatePlugin,
	PlateElement,
	type PlateElementProps,
	useFocused,
	useSelected,
} from "platejs/react";
import type { KeyboardEvent } from "react";
import { HoverPreview } from "@/src/components/hover-cards/hover-preview";
import { fromPostMarkdown, type RichNode } from "@/src/lib/post-markdown";
import { MENTION_TYPE, type MentionNode } from "@/src/lib/post-mention";
import { mentionKeys } from "./mention-keys";
import { MENTION_CHIP } from "./mention-link";
import { MentionMenu } from "./mention-menu";
import { hasMention, pastedMentions, tokenText } from "./mention-paste";
import { leaveChip, pressChip } from "./mention-trigger";

/** A mention in the editor: one chip that cannot be typed into. */
function MentionElement(props: PlateElementProps) {
	const element = props.element as unknown as MentionNode;
	const selected = useSelected();
	const focused = useFocused();
	return (
		<PlateElement
			{...props}
			as="span"
			attributes={{
				...props.attributes,
				contentEditable: false,
				"data-mention": element.handle,
				"data-mention-name": element.value,
			}}
			className="inline"
		>
			<HoverPreview
				className={cn(MENTION_CHIP, selected && focused && "ring-2 ring-ring")}
				target={{ handle: element.handle, type: "person" }}
			>
				@{element.value}
			</HoverPreview>
			{props.children}
		</PlateElement>
	);
}

/** Whether a key puts something in the words, also through an IME (229). */
function writes(event: KeyboardEvent): boolean {
	if (event.ctrlKey || event.metaKey) {
		return false;
	}
	return (
		event.key.length === 1 || event.key === "Enter" || event.keyCode === 229
	);
}

/**
 * All of @mentions in one plugin: the chip, the list that opens while an @ is
 * typed, and its keys. Goes last in the plugins of an editor.
 *
 * A copy keeps each mention as its saved Markdown in the plain text, and a
 * paste of that text, or of a post copied from the page, brings the mentions
 * back as chips.
 */
export const MentionPlugin = createPlatePlugin({
	handlers: {
		// A cursor in a chip takes no words, and hides the keyboard of a phone.
		onClick: ({ editor, event }) =>
			!event.shiftKey && event.detail < 3 && pressChip(editor, event.target),
		onKeyDown: ({ editor, event }) => {
			// The editor used this key already, as it does with Tab.
			if (event.defaultPrevented) {
				return false;
			}
			if (!mentionKeys(editor)?.onKey(event)) {
				if (writes(event)) {
					leaveChip(editor);
				}
				return false;
			}
			// The list took it, so it folds no composer and closes no dialog.
			event.preventDefault();
			event.stopPropagation();
			event.nativeEvent.stopImmediatePropagation();
			return true;
		},
	},
	key: MENTION_TYPE,
	node: {
		component: MentionElement,
		isElement: true,
		isInline: true,
		isMarkableVoid: false,
		isVoid: true,
	},
	render: { afterEditable: MentionMenu },
}).overrideEditor(
	({
		editor,
		tf: { insertBreak, insertData, insertText, setFragmentData, tab },
	}) => ({
		transforms: {
			insertBreak() {
				leaveChip(editor);
				insertBreak();
			},
			insertData(data) {
				leaveChip(editor);
				const markdown = pastedMentions(data);
				if (markdown === null) {
					insertData(data);
				} else {
					editor.tf.insertFragment(
						fromPostMarkdown(markdown, { mentions: true }) as Descendant[]
					);
				}
				leaveChip(editor);
			},
			insertText(text, options) {
				if (!options?.at) {
					leaveChip(editor);
				}
				insertText(text, options);
			},
			setFragmentData(data, originEvent) {
				setFragmentData(data, originEvent);
				const fragment = editor.api.fragment() as unknown as RichNode[];
				if (hasMention(fragment)) {
					data.setData("text/plain", tokenText(fragment));
				}
			},
			tab(options) {
				return (
					(!options.reverse && mentionKeys(editor)?.onTab()) || tab(options)
				);
			},
		},
	})
);
