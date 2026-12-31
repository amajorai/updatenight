"use client";

import { MESSAGE_MAX_LENGTH } from "@updatenight/types";
import { ArrowUp } from "lucide-react";
import { type KeyboardEvent, useId, useRef } from "react";
import { FieldEmojiButton } from "@/src/components/emoji/field-emoji-button";
import { useGrowingField } from "@/src/hooks/use-growing-field";
import { useLiveState } from "@/src/lib/live-state";
import { messageDrafts } from "./message-state";

const MAX_FIELD_HEIGHT = 160;
/** The count shows once this few characters are left. */
const COUNT_FROM_LEFT = 200;

/** On a phone's keyboard Enter is a new line; the button sends. */
function entersNewLine(): boolean {
	return window.matchMedia("(pointer: coarse)").matches;
}

/** The field to write in; what is typed stays while the tab is open. */
export function ComposeBar({
	conversationId,
	name,
	onSend,
}: {
	conversationId: string;
	name: string;
	onSend: (body: string) => void;
}) {
	const id = useId();
	const field = useRef<HTMLTextAreaElement>(null);
	const body = useLiveState(messageDrafts, conversationId) ?? "";
	const left = MESSAGE_MAX_LENGTH - body.length;

	useGrowingField(field, body, MAX_FIELD_HEIGHT);

	function send() {
		const text = body.trim();
		if (text) {
			onSend(text);
			messageDrafts.set(conversationId, "");
		}
	}

	function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
		if (event.nativeEvent.isComposing || event.keyCode === 229) {
			return;
		}
		if (event.key === "Enter" && !event.shiftKey && !entersNewLine()) {
			event.preventDefault();
			send();
		}
	}

	return (
		<form
			className="rounded-[24px] bg-background"
			onSubmit={(event) => {
				event.preventDefault();
				send();
			}}
		>
			<div className="flex items-end gap-2 rounded-[24px] bg-frame py-1.5 pr-1.5 pl-4 focus-within:ring-2 focus-within:ring-ring">
				<label className="sr-only" htmlFor={id}>
					Message {name}
				</label>
				<textarea
					className="field-sizing-content min-h-9 min-w-0 flex-1 resize-none bg-transparent py-1.5 text-base text-foreground leading-normal outline-none placeholder:text-foreground/60 md:text-[15px]"
					id={id}
					maxLength={MESSAGE_MAX_LENGTH}
					onChange={(event) =>
						messageDrafts.set(conversationId, event.target.value)
					}
					onKeyDown={onKeyDown}
					placeholder="Write a message"
					ref={field}
					rows={1}
					style={{ maxHeight: MAX_FIELD_HEIGHT }}
					value={body}
				/>
				{left <= COUNT_FROM_LEFT && (
					<span className="shrink-0 self-center text-[12.5px] text-foreground/60 tabular-nums">
						{left}
						<span className="sr-only"> characters left</span>
					</span>
				)}
				<FieldEmojiButton
					className="-mr-1 flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-foreground/60 outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
					field={field}
					max={MESSAGE_MAX_LENGTH}
					onText={(text) => messageDrafts.set(conversationId, text)}
				/>
				<button
					aria-label="Send"
					className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-foreground text-background outline-none transition-opacity focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default disabled:opacity-35"
					disabled={!body.trim()}
					type="submit"
				>
					<ArrowUp
						aria-hidden="true"
						className="size-[18px]"
						strokeWidth={2.25}
					/>
				</button>
			</div>
		</form>
	);
}
