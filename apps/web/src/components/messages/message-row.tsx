"use client";

import type { DirectMessageItem } from "@updatenight/types";
import {
	DropDrawer,
	DropDrawerContent,
	DropDrawerItem,
	DropDrawerSeparator,
	DropDrawerTrigger,
} from "@updatenight/ui/components/drop-drawer";
import { LocalTime } from "@updatenight/ui/components/time-zone";
import { cn } from "@updatenight/ui/lib/utils";
import { Copy, Flag, MoreHorizontal, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import { useState } from "react";
import { toast } from "sonner";
import { CARD_MENU_TRIGGER } from "@/src/components/card-feedback/card-feedback";
import { ReportDialog } from "@/src/components/card-feedback/report-dialog";
import { conversationApiPath, type UnsentMessage } from "@/src/lib/messages";
import { MessageText } from "./message-text";

function Bubble({
	children,
	className,
	mine,
	name,
	text,
}: {
	/** What stands beside the bubble. */
	children?: ReactNode;
	className?: string;
	mine: boolean;
	name: string;
	text: string;
}) {
	return (
		<div
			className={cn(
				"flex max-w-[88%] items-center gap-1 sm:max-w-[75%]",
				mine && "flex-row-reverse"
			)}
		>
			<div
				className={cn(
					"min-w-0 rounded-[20px] px-4 py-2",
					mine ? "bg-foreground text-background" : "bg-frame text-foreground",
					className
				)}
			>
				<span className="sr-only">{mine ? "You" : name}: </span>
				<MessageText text={text} />
			</div>
			{children}
		</div>
	);
}

async function copyText(text: string) {
	try {
		await navigator.clipboard.writeText(text);
		toast.success("Message copied");
	} catch {
		toast.error("Could not copy the message.");
	}
}

/** The "..." of a message: copy it, delete it for yourself, or report it. */
function MessageMenu({
	conversationId,
	message,
	name,
	onDelete,
}: {
	conversationId: string;
	message: DirectMessageItem;
	name: string;
	onDelete: () => void;
}) {
	const [reporting, setReporting] = useState(false);
	const [everReported, setEverReported] = useState(false);
	return (
		<>
			<DropDrawer>
				<DropDrawerTrigger
					aria-label={
						message.mine
							? "More for your message"
							: `More for ${name}'s message`
					}
					className={cn(
						CARD_MENU_TRIGGER,
						"transition-opacity focus-visible:opacity-100 group-focus-within/message:opacity-100 group-hover/message:opacity-100 aria-expanded:opacity-100 [@media(hover:hover)]:opacity-0"
					)}
					data-hold-trigger=""
				>
					<MoreHorizontal aria-hidden="true" className="size-4" />
				</DropDrawerTrigger>
				<DropDrawerContent
					align={message.mine ? "end" : "start"}
					className="w-52"
				>
					<DropDrawerItem onClick={() => copyText(message.body)}>
						<Copy aria-hidden="true" />
						Copy text
					</DropDrawerItem>
					<DropDrawerSeparator />
					<DropDrawerItem afterClose={onDelete} variant="destructive">
						<Trash2 aria-hidden="true" />
						Delete for you
					</DropDrawerItem>
					{!message.mine && (
						<DropDrawerItem
							afterClose={() => setReporting(true)}
							onClick={() => setEverReported(true)}
							variant="destructive"
						>
							<Flag aria-hidden="true" />
							Report message
						</DropDrawerItem>
					)}
				</DropDrawerContent>
			</DropDrawer>
			{everReported && (
				<ReportDialog
					onOpenChange={setReporting}
					onReported={() => setReporting(false)}
					open={reporting}
					target={{
						noun: "message",
						path: `${conversationApiPath(conversationId)}/messages/${encodeURIComponent(message.id)}/report`,
						targetId: message.id,
						targetType: "message",
					}}
				/>
			)}
		</>
	);
}

/** One message, with its time when it ends a run of messages. */
export function MessageRow({
	conversationId,
	message,
	name,
	onDelete,
	showTime,
}: {
	conversationId: string;
	message: DirectMessageItem;
	name: string;
	onDelete: () => void;
	showTime: boolean;
}) {
	const { mine } = message;
	return (
		<li
			className={cn(
				"group/message flex flex-col",
				mine ? "items-end" : "items-start",
				showTime ? "mb-4" : "mb-1"
			)}
			data-hold-menu=""
		>
			<Bubble mine={mine} name={name} text={message.body}>
				<MessageMenu
					conversationId={conversationId}
					message={message}
					name={name}
					onDelete={onDelete}
				/>
			</Bubble>
			{showTime && (
				<LocalTime
					className="mt-1 px-1 text-[12px] text-foreground/60 tabular-nums"
					format="shortDateTime"
					value={message.sentAt}
				/>
			)}
		</li>
	);
}

const SMALL_ACTION =
	"cursor-pointer rounded font-medium text-foreground underline underline-offset-[3px] outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** A message on its way, or one that was not sent, to try again. */
export function UnsentRow({
	item,
	onDiscard,
	onSendAgain,
}: {
	item: UnsentMessage;
	onDiscard: () => void;
	onSendAgain: () => void;
}) {
	return (
		<li className="mb-4 flex flex-col items-end">
			<Bubble className="opacity-60" mine name="You" text={item.body} />
			{item.problem ? (
				<div className="mt-1 flex flex-wrap items-center justify-end gap-x-3 gap-y-1 px-1 text-[13px]">
					<span className="text-destructive" role="alert">
						{item.problem}
					</span>
					<button className={SMALL_ACTION} onClick={onSendAgain} type="button">
						Try again
					</button>
					<button className={SMALL_ACTION} onClick={onDiscard} type="button">
						Delete
					</button>
				</div>
			) : (
				<span className="mt-1 px-1 text-[12px] text-foreground/60">
					Sending…
				</span>
			)}
		</li>
	);
}
