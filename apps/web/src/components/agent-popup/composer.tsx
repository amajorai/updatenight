"use client";

import { cn } from "@updatenight/ui/lib/utils";
import type { ChatStatus } from "ai";
import { ArrowUp, Square } from "lucide-react";
import {
	type KeyboardEvent,
	useContext,
	useId,
	useLayoutEffect,
	useRef,
} from "react";
import { requireConnection } from "@/src/lib/offline/use-online";
import { ASK_MAX_LENGTH } from "./ask-event";
import { AddPictureButton, PictureStrip } from "./chat-pictures";
import { PageContextBar } from "./page-context-bar";
import { ChatPicturesContext } from "./use-chat-pictures";

// 14px text on a 1.4 line, five lines and the field's own 8px top and bottom.
const MAX_FIELD_HEIGHT = Math.ceil(5 * 14 * 1.4 + 16);

export interface ComposerProps {
	autoFocus?: boolean;
	onChange: (value: string) => void;
	onSend: (message: { role: "user"; content: string }) => void;
	onStop: () => void;
	status: ChatStatus;
	value: string;
}

/**
 * The soft field of the popup: the muted fill, an 18px corner, up to five
 * lines before it scrolls, and a round send button that turns into Stop
 * while the answer streams. Enter sends, Shift+Enter breaks the line. A
 * message can be pictures alone, and waits until they are up.
 */
export function Composer({
	autoFocus,
	onChange,
	onSend,
	onStop,
	status,
	value,
}: ComposerProps) {
	const id = useId();
	const field = useRef<HTMLTextAreaElement>(null);
	const busy = status === "streaming" || status === "submitted";
	const pictures = useContext(ChatPicturesContext);
	const uploading = pictures?.busy ?? false;
	const empty = value.trim().length === 0 && !pictures?.ready;

	// biome-ignore lint/correctness/useExhaustiveDependencies: the field grows with its text
	useLayoutEffect(() => {
		const node = field.current;
		if (!node) {
			return;
		}
		node.style.height = "auto";
		node.style.height = `${Math.min(node.scrollHeight, MAX_FIELD_HEIGHT)}px`;
	}, [value]);

	const send = () => {
		const content = value.trim();
		// Offline nothing is sent, so the words stay in the field.
		if (empty || busy || uploading || !requireConnection()) {
			return;
		}
		onSend({ role: "user", content });
		onChange("");
	};

	const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
		if (
			event.key === "Enter" &&
			!event.shiftKey &&
			!event.nativeEvent.isComposing
		) {
			event.preventDefault();
			send();
		}
	};

	return (
		<form
			className="shrink-0 px-4 pt-2 pb-4"
			onSubmit={(event) => {
				event.preventDefault();
				if (busy) {
					onStop();
				} else {
					send();
				}
			}}
		>
			<PageContextBar />
			<PictureStrip />
			<div className="flex items-end gap-1 rounded-[18px] bg-muted py-1.5 pr-1.5 pl-4 transition-shadow focus-within:ring-1 focus-within:ring-foreground/10">
				<label className="sr-only" htmlFor={id}>
					Message Update Night
				</label>
				<textarea
					// biome-ignore lint/a11y/noAutofocus: the popup opens to type in it
					autoFocus={autoFocus}
					className="min-h-9 flex-1 resize-none bg-transparent py-2 text-[14px] text-foreground leading-[1.4] outline-none placeholder:text-muted-foreground"
					enterKeyHint="send"
					id={id}
					maxLength={ASK_MAX_LENGTH}
					onChange={(event) => onChange(event.target.value)}
					onKeyDown={onKeyDown}
					placeholder="Ask Update Night"
					ref={field}
					rows={1}
					style={{ maxHeight: MAX_FIELD_HEIGHT }}
					value={value}
				/>
				<AddPictureButton />
				<button
					aria-label={busy ? "Stop" : "Send"}
					className={cn(
						"flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground outline-none transition-opacity focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-muted disabled:opacity-35"
					)}
					disabled={!busy && (empty || uploading)}
					type="submit"
				>
					{busy ? (
						<Square className="size-3.5" fill="currentColor" strokeWidth={0} />
					) : (
						<ArrowUp className="size-[18px]" strokeWidth={2.25} />
					)}
				</button>
			</div>
		</form>
	);
}

/** The same field in AgentChat's input slot, which hands over loose props. */
export function ComposerSlot(props: {
	onSend: (message: { role: "user"; content: string }) => void;
	onStop: () => void;
	status: ChatStatus;
	[key: string]: unknown;
}) {
	return (
		<Composer
			onChange={
				typeof props.onChange === "function"
					? (props.onChange as (value: string) => void)
					: () => undefined
			}
			onSend={props.onSend}
			onStop={props.onStop}
			status={props.status}
			value={typeof props.value === "string" ? props.value : ""}
		/>
	);
}
