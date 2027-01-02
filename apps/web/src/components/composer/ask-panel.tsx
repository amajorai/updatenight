"use client";

import { cn } from "@updatenight/ui/lib/utils";
import { ArrowUp } from "lucide-react";
import type { KeyboardEvent } from "react";
import { useRef } from "react";
import { useGrowingField } from "@/src/hooks/use-growing-field";
import { requireConnection } from "@/src/lib/offline/use-online";
import { ASK_MAX_LENGTH, requestAsk } from "../agent-popup/ask-event";
import { ASK_PROMPT } from "./composer-model";
import { modePanelId } from "./mode-row";

/** Six lines of 15px text; longer questions scroll. */
const MAX_FIELD_HEIGHT = 144;

/**
 * The dock's AI tab: a question for the Update Night chat, which opens with
 * it and answers there. Enter asks, Shift+Enter breaks the line. The words
 * stay in the box when the chat could not take them.
 */
export function AskPanel({
	dockId,
	onAsked,
	onKeyDown,
	onQuestion,
	question,
	tall = false,
}: {
	dockId: string;
	onAsked: () => void;
	/** The dock's own keys; true when it took the key. */
	onKeyDown: (event: KeyboardEvent<HTMLElement>) => boolean;
	onQuestion: (question: string) => void;
	question: string;
	/** In the dialog the box takes all the room there is. */
	tall?: boolean;
}) {
	const field = useRef<HTMLTextAreaElement>(null);

	useGrowingField(
		field,
		question,
		tall ? Number.POSITIVE_INFINITY : MAX_FIELD_HEIGHT
	);

	function ask() {
		if (question.trim() && requireConnection() && requestAsk(question)) {
			onAsked();
		}
	}

	return (
		<form
			aria-labelledby={`${modePanelId(dockId, "ai")}-tab`}
			className={cn("flex items-end gap-2 pl-1", tall && "min-h-0 flex-1")}
			id={modePanelId(dockId, "ai")}
			onSubmit={(event) => {
				event.preventDefault();
				ask();
			}}
			role="tabpanel"
		>
			<textarea
				aria-label={ASK_PROMPT}
				className={cn(
					"field-sizing-content min-h-9 min-w-0 flex-1 resize-none overflow-y-auto overscroll-contain bg-transparent py-1.5 text-[15px] text-foreground leading-6 outline-none placeholder:text-foreground/60",
					tall && "max-h-full self-stretch"
				)}
				data-ask=""
				enterKeyHint="send"
				maxLength={ASK_MAX_LENGTH}
				onChange={(event) => onQuestion(event.target.value)}
				onKeyDown={(event) => {
					if (event.nativeEvent.isComposing || onKeyDown(event)) {
						return;
					}
					if (event.key === "Enter" && !event.shiftKey) {
						event.preventDefault();
						ask();
					}
				}}
				placeholder={ASK_PROMPT}
				ref={field}
				rows={1}
				style={tall ? undefined : { maxHeight: MAX_FIELD_HEIGHT }}
				value={question}
			/>
			<button
				aria-label="Ask"
				className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-foreground text-background outline-none transition-opacity hover:opacity-85 focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40"
				disabled={!question.trim()}
				type="submit"
			>
				<ArrowUp
					aria-hidden="true"
					className="size-[18px]"
					strokeWidth={2.25}
				/>
			</button>
		</form>
	);
}
