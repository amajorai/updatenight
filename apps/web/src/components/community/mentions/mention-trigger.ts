import type { MentionPerson } from "@updatenight/types";
import { type Descendant, type Path, PathApi } from "platejs";
import type { PlateEditor } from "platejs/react";
import { MENTION_TYPE, mentionNode } from "@/src/lib/post-mention";

/** What is typed after an @ at the cursor: letters, digits, _ . and -. */
const TRIGGER_RE = /(?:^|[\s("'])@([\p{L}\p{N}_.-]{0,24})$/u;
/**
 * Only this much text before the cursor is looked at, so a long post costs
 * no more per key than a short one: 24 letters of two units, the @ and the
 * sign before it.
 */
const LOOK_BACK = 50;

/** An @ being typed: where it starts and the words after it so far. */
export interface MentionTrigger {
	end: number;
	path: Path;
	query: string;
	start: number;
}

interface TextLike {
	text?: unknown;
	[mark: string]: unknown;
}

function textAt(editor: PlateEditor, path: Path): TextLike | null {
	const node = editor.api.node(path)?.[0] as TextLike | undefined;
	return typeof node?.text === "string" ? node : null;
}

/** The @ being typed at the cursor, or null. */
export function mentionTrigger(editor: PlateEditor): MentionTrigger | null {
	const selection = editor.selection;
	if (!(selection && editor.api.isCollapsed())) {
		return null;
	}
	const { offset, path } = selection.anchor;
	const text = textAt(editor, path)?.text as string | undefined;
	if (text === undefined) {
		return null;
	}
	const before = text.slice(Math.max(0, offset - LOOK_BACK), offset);
	const query = TRIGGER_RE.exec(before)?.[1];
	if (query === undefined) {
		return null;
	}
	return { end: offset, path, query, start: offset - query.length - 1 };
}

/** One word for the @ at the cursor, which changes only when the @ does. */
export function triggerKey(editor: PlateEditor): string {
	const found = mentionTrigger(editor);
	return found ? `${found.path.join(".")}:${found.start}:${found.query}` : "";
}

/**
 * Puts the picked person in place of the @ and what was typed after it, with
 * a space behind it and the cursor behind that. False when no @ is there.
 *
 * The chip goes in before the typed words go out: a line that held only the
 * @ loses its text node with them, and every place counted from it.
 */
export function insertMention(
	editor: PlateEditor,
	person: Pick<MentionPerson, "displayName" | "handle">
): boolean {
	const trigger = mentionTrigger(editor);
	const typed = trigger && textAt(editor, trigger.path);
	if (!(trigger && typed)) {
		return false;
	}
	const { end, path, start } = trigger;
	const next = PathApi.next(path);
	const after =
		(typed.text as string).charAt(end) ||
		String(textAt(editor, next)?.text ?? "").charAt(0);
	const chip = mentionNode(person.handle, person.displayName);
	editor.tf.withoutNormalizing(() => {
		editor.tf.insertNodes(
			(after === " "
				? [chip]
				: [chip, { ...typed, text: " " }]) as unknown as Descendant[],
			{ at: { offset: end, path }, select: false }
		);
		const placed = editor.api.pathRef(next);
		editor.tf.delete({
			at: { anchor: { offset: start, path }, focus: { offset: end, path } },
		});
		const chipPath = placed.unref();
		if (chipPath) {
			editor.tf.select({ offset: 1, path: PathApi.next(chipPath) });
		}
	});
	return true;
}

/**
 * Moves a cursor that is inside a chip behind it. A chip takes no text, so
 * without this what is typed there would be lost.
 */
export function leaveChip(editor: PlateEditor): void {
	if (!(editor.selection && editor.api.isCollapsed())) {
		return;
	}
	const chip = editor.api.above({ match: { type: MENTION_TYPE } });
	if (chip) {
		goBehind(editor, chip[1]);
	}
}

/**
 * Puts the cursor behind a chip. The page gets it at once and not with the
 * next drawing: a browser sends no input at all for a key that is pressed
 * while its own cursor is still in a chip.
 */
function goBehind(editor: PlateEditor, chip: Path): void {
	const behind = editor.api.start(PathApi.next(chip));
	if (!behind) {
		return;
	}
	editor.tf.select(behind);
	try {
		const at = editor.api.toDOMRange({ anchor: behind, focus: behind });
		if (at) {
			window.getSelection()?.collapse(at.startContainer, at.startOffset);
		}
	} catch {
		// The words on the page are one step behind; drawing them sets it.
	}
}

/** Puts the cursor behind a chip that was pressed. False for other places. */
export function pressChip(editor: PlateEditor, target: EventTarget): boolean {
	const chip = target instanceof Element && target.closest("[data-mention]");
	const node = chip && editor.api.toSlateNode(chip);
	const path = node && editor.api.findPath(node);
	if (!path) {
		return false;
	}
	goBehind(editor, path);
	return true;
}
