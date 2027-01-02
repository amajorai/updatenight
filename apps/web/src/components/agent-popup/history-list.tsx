"use client";

import {
	useInfiniteQuery,
	useMutation,
	useQueryClient,
} from "@tanstack/react-query";
import {
	EditableField,
	useEditable,
} from "@updatenight/ui/components/editable";
import { Spinner } from "@updatenight/ui/components/spinner";
import { cn } from "@updatenight/ui/lib/utils";
import { Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { TimeAgo } from "@/src/components/time-ago";
import {
	AgentApiError,
	type ConversationSummary,
	deleteConversation,
	fetchConversations,
	renameConversation,
} from "./agent-api";
import { pill } from "./approve-card";
import { ShowMore } from "./show-more";

export const CONVERSATIONS_QUERY_KEY = ["agent-conversations"] as const;
const MAX_TITLE_LENGTH = 80;

const rowButton =
	"flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-11 [&_svg]:size-4";

const openButton =
	"flex min-w-0 flex-1 flex-col items-start rounded-xl px-2 py-2 text-left outline-none";

function errorText(error: unknown, fallback: string): string {
	return error instanceof AgentApiError ? error.message : fallback;
}

interface RowProps {
	active: boolean;
	item: ConversationSummary;
	onDeleted: (id: string) => void;
	onOpen: (id: string) => void;
}

function ConversationRow({ active, item, onDeleted, onOpen }: RowProps) {
	const queryClient = useQueryClient();
	const [deleting, setDeleting] = useState(false);
	const refresh = () =>
		queryClient.invalidateQueries({ queryKey: CONVERSATIONS_QUERY_KEY });

	const title = useEditable({
		label: "Chat name",
		maxLength: MAX_TITLE_LENGTH,
		onSave: async (next) => {
			try {
				await renameConversation(item.id, next);
			} catch (error) {
				return errorText(error, "Couldn't rename it.");
			}
			refresh();
			return true;
		},
		value: item.title,
	});
	const remove = useMutation({
		mutationFn: () => deleteConversation(item.id),
		onError: (error) => toast.error(errorText(error, "Couldn't delete it.")),
		onSuccess: () => {
			onDeleted(item.id);
			refresh();
		},
	});

	if (deleting) {
		return (
			<li className="flex min-h-12 items-center gap-2 py-2">
				<p className="min-w-0 flex-1 truncate text-[14px]">
					Delete “{title.shown}”?
				</p>
				<button
					className={cn(
						pill,
						"h-9 bg-destructive/14 text-destructive hover:bg-destructive/20"
					)}
					disabled={remove.isPending}
					onClick={() => remove.mutate()}
					type="button"
				>
					{remove.isPending ? <Spinner /> : null}
					Delete
				</button>
				<button
					className={cn(pill, "h-9 bg-muted text-foreground hover:bg-muted/70")}
					onClick={() => setDeleting(false)}
					type="button"
				>
					Cancel
				</button>
			</li>
		);
	}

	const changed = (
		<span className="text-[13px] text-muted-foreground">
			<TimeAgo value={item.updatedAt} />
		</span>
	);

	return (
		<li className="flex min-h-12 items-center gap-1">
			{title.editing ? (
				<div className={openButton}>
					<EditableField
						className="w-full text-[14px] leading-snug"
						edit={title}
					/>
					{changed}
				</div>
			) : (
				<button
					{...title.opener}
					aria-current={active ? "true" : undefined}
					className={cn(
						openButton,
						"transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring",
						active && "bg-muted"
					)}
					onClick={() => onOpen(item.id)}
					type="button"
				>
					<span className="w-full truncate text-[14px] leading-snug">
						{title.shown}
					</span>
					{changed}
				</button>
			)}
			<button
				aria-label={`Rename ${title.shown}`}
				className={rowButton}
				onClick={title.start}
				type="button"
			>
				<Pencil aria-hidden="true" />
			</button>
			<button
				aria-label={`Delete ${title.shown}`}
				className={rowButton}
				onClick={() => setDeleting(true)}
				type="button"
			>
				<Trash2 aria-hidden="true" />
			</button>
		</li>
	);
}

/**
 * The member's saved chats, last changed first. A chat reopens on tap and
 * can be renamed or deleted in its row.
 */
export function HistoryList({
	activeId,
	onDeleted,
	onOpen,
}: {
	activeId: string;
	onDeleted: (id: string) => void;
	onOpen: (id: string) => void;
}) {
	const query = useInfiniteQuery({
		queryKey: CONVERSATIONS_QUERY_KEY,
		queryFn: ({ pageParam }) => fetchConversations(pageParam),
		initialPageParam: null as string | null,
		getNextPageParam: (last) => last.nextCursor,
		retry: 1,
	});

	if (query.isPending) {
		return (
			<div
				className="flex flex-1 items-center justify-center gap-2 text-[13px] text-muted-foreground"
				role="status"
			>
				<Spinner />
				Loading chats
			</div>
		);
	}

	// Only without any chats: a failed "Show more" keeps the ones there are.
	if (!query.data) {
		return (
			<div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
				<p className="text-[14px] text-muted-foreground">
					{errorText(query.error, "Couldn't load your chats.")}
				</p>
				<button
					className={cn(pill, "h-9 bg-muted text-foreground hover:bg-muted/70")}
					onClick={() => query.refetch()}
					type="button"
				>
					Try again
				</button>
			</div>
		);
	}

	const items = query.data.pages.flatMap((page) => page.items);
	if (items.length === 0) {
		return (
			<div className="flex flex-1 items-center justify-center px-8 text-center">
				<p
					className="max-w-[26ch] text-[14px] text-muted-foreground"
					data-testid="agent-history-empty"
				>
					No saved chats yet. Your chats are saved here as you talk.
				</p>
			</div>
		);
	}

	return (
		<div className="min-h-0 flex-1 overflow-y-auto px-2 pt-1 pb-4">
			<ul>
				{items.map((item) => (
					<ConversationRow
						active={item.id === activeId}
						item={item}
						key={item.id}
						onDeleted={onDeleted}
						onOpen={onOpen}
					/>
				))}
			</ul>
			<ShowMore failed="Couldn't load more chats." query={query} />
		</div>
	);
}
