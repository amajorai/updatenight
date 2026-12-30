"use client";

import { useChat } from "@ai-sdk/react";
import { Drawer as DrawerPrimitive } from "@base-ui/react/drawer";
import { useQueryClient } from "@tanstack/react-query";
import { AgentChat } from "@updatenight/ui/components/agent-elements/agent-chat";
import { PhoneDrawerContent } from "@updatenight/ui/components/phone-drawer";
import {
	PopoverDrawer,
	PopoverDrawerContent,
	PopoverDrawerTrigger,
} from "@updatenight/ui/components/popover-drawer";
import { useBackStep } from "@updatenight/ui/hooks/use-back-step";
import { useIsPhone } from "@updatenight/ui/hooks/use-media-query";
import { DefaultChatTransport } from "ai";
import { SlidersHorizontal, SquarePen, X } from "lucide-react";
import {
	useCallback,
	useEffect,
	useId,
	useMemo,
	useRef,
	useState,
} from "react";
import { SlidingTabs } from "@/src/components/motion/sliding-tabs";
import { NextAgentImage } from "@/src/components/next-agent-image";
import { describeChatError } from "@/src/lib/ai-chat-error";
import { requireConnection, useOnline } from "@/src/lib/offline/use-online";
import { ACTIVITY_QUERY_KEY, ActivityList, AskSetting } from "./activity-list";
import {
	type ActionResult,
	actionResultParts,
	isActionResultMessage,
	isWaitingForApproval,
	type PendingAction,
	parseSettledStore,
	putSettled,
	SETTLED_STORAGE_KEY,
	type SettledAction,
	type SettledStore,
	shouldTellModel,
	withPendingActionParts,
} from "./agent-actions";
import { agentChatUrl, fetchConversation } from "./agent-api";
import { AgentActionsContext } from "./approve-card";
import type { AskedQuestion } from "./ask-event";
import { Composer } from "./composer";
import { CONVERSATIONS_QUERY_KEY, HistoryList } from "./history-list";
import { ChatLoading, storeChatId, useOpenChat } from "./open-chat";
import { PageContextProvider, usePageContext } from "./page-context-bar";
import { SLOTS, STARTERS } from "./popup-slots";
import { withSavedMessages } from "./saved-messages";
import { useSendAsked } from "./use-asked";
import { ChatPicturesContext, useChatPictures } from "./use-chat-pictures";

export type AgentTab = "chat" | "history" | "activity";

const TABS = [
	{ value: "chat", label: "Chat", href: "?agent=open" },
	{ value: "history", label: "History", href: "?agent=history" },
	{ value: "activity", label: "Activity", href: "?agent=activity" },
] as const;

const iconButton =
	"flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-expanded:bg-muted aria-expanded:text-foreground [&_svg]:size-[18px]";

/** The settled actions of this browser, read once and written on change. */
function useSettledStore() {
	const [settled, setSettled] = useState<SettledStore>({});
	useEffect(() => {
		try {
			setSettled(
				parseSettledStore(window.localStorage.getItem(SETTLED_STORAGE_KEY))
			);
		} catch {
			// Storage is off: settled lines last for this page only.
		}
	}, []);
	const settle = useCallback((actionId: string, value: SettledAction) => {
		setSettled((current) => {
			const next = putSettled(current, actionId, value, Date.now());
			try {
				window.localStorage.setItem(SETTLED_STORAGE_KEY, JSON.stringify(next));
			} catch {
				// Kept in memory only.
			}
			return next;
		});
	}, []);
	return { settled, settle };
}

export interface AgentPopupProps {
	/** Questions from the composer dock that are not sent yet. */
	asked: AskedQuestion[];
	/** Where focus goes back when the popup closes. */
	onActivity: (state: { waiting: boolean; working: boolean }) => void;
	onAsked: (id: number) => void;
	onOpenChange: (open: boolean) => void;
	open: boolean;
	/** A tab asked for from outside (a link with ?agent=activity). */
	tabRequest: { at: number; tab: AgentTab } | null;
}

/**
 * The agent popup: a 400px panel above the launcher from 640px up, the site's
 * bottom sheet on phones. The chat stays mounted while it is closed, so a
 * reply keeps streaming and the launcher can show it is working.
 */
export default function AgentPopup({
	asked,
	onActivity,
	onAsked,
	onOpenChange,
	open,
	tabRequest,
}: AgentPopupProps) {
	const phone = useIsPhone();
	const titleId = useId();
	const queryClient = useQueryClient();
	const [tab, setTab] = useState<AgentTab>("chat");
	const [draft, setDraft] = useState("");
	const { settled, settle } = useSettledStore();
	const openChat = useOpenChat();
	const pageContext = usePageContext();
	const pictures = useChatPictures(openChat.chat.id, open);
	const transport = useMemo(
		() =>
			new DefaultChatTransport({
				api: agentChatUrl(),
				credentials: "include",
				// The server keeps the conversation; each request sends the chat id
				// and the new message only.
				prepareSendMessagesRequest: ({ id, messageId, messages, trigger }) => ({
					body: { id, messageId, messages: messages.slice(-1), trigger },
				}),
			}),
		[]
	);
	const {
		clearError,
		error,
		messages,
		regenerate,
		sendMessage,
		setMessages,
		status,
		stop,
	} = useChat({
		id: openChat.chat.id,
		messages: openChat.chat.messages,
		onFinish: () =>
			queryClient.invalidateQueries({ queryKey: CONVERSATIONS_QUERY_KEY }),
		transport,
	});
	const queued = useRef<ReturnType<typeof actionResultParts>[]>([]);
	const panel = useRef<HTMLElement>(null);

	// Opening the panel puts the cursor in the field (phones keep the
	// keyboard down until the member taps it).
	useEffect(() => {
		if (open && !phone) {
			panel.current?.querySelector("textarea")?.focus();
		}
	}, [open, phone]);

	useEffect(() => {
		if (tabRequest) {
			setTab(tabRequest.tab);
			if (!phone) {
				panel.current?.querySelector("textarea")?.focus();
			}
		}
	}, [phone, tabRequest]);

	const busy = status === "streaming" || status === "submitted";

	// A chat with a message in it is the one a refresh reopens.
	const chatId = openChat.chat.id;
	const started = messages.length > 0;
	useEffect(() => {
		if (started) {
			openChat.wanted.current = chatId;
			storeChatId(chatId);
		}
	}, [chatId, openChat.wanted, started]);

	// Opening the panel again shows what was said meanwhile in another tab or
	// on another device.
	const wasOpen = useRef(open);
	useEffect(() => {
		const reopened = open && !wasOpen.current;
		wasOpen.current = open;
		if (!reopened || busy || messages.length === 0) {
			return;
		}
		fetchConversation(chatId)
			.then((saved) => {
				if (saved && saved.messages.length > 0) {
					setMessages((current) =>
						withSavedMessages(current, messages, saved.messages)
					);
				}
			})
			.catch(() => undefined);
	}, [busy, chatId, messages, open, setMessages]);

	const waiting = isWaitingForApproval(messages, settled, Date.now());
	useEffect(() => {
		onActivity({ waiting, working: busy });
	}, [busy, onActivity, waiting]);

	// Results go back to the model as soon as no answer is streaming.
	useEffect(() => {
		if (busy || queued.current.length === 0) {
			return;
		}
		const next = queued.current.shift();
		if (next) {
			sendMessage({ parts: next });
		}
	}, [busy, sendMessage]);

	const reportResult = useCallback(
		(action: PendingAction, result: ActionResult) => {
			queryClient.invalidateQueries({ queryKey: ACTIVITY_QUERY_KEY });
			if (!shouldTellModel(result)) {
				return;
			}
			const parts = actionResultParts(action, result);
			if (busy) {
				queued.current.push(parts);
				return;
			}
			sendMessage({ parts });
		},
		[busy, queryClient, sendMessage]
	);
	const actions = useMemo(
		() => ({ reportResult, settle, settled }),
		[reportResult, settle, settled]
	);

	// What the member sees: the messages sent back for the model stay out,
	// pending actions become cards.
	const shown = useMemo(
		() =>
			withPendingActionParts(
				messages.filter((message) => !isActionResultMessage(message))
			),
		[messages]
	);
	const shownError = useMemo(
		() => (error ? new Error(describeChatError(error).message) : undefined),
		[error]
	);

	const send = (message: { role: "user"; content: string }) => {
		if (!requireConnection()) {
			return;
		}
		sendMessage({
			parts: [
				...pageContext.take(),
				...pictures.take(),
				...(message.content
					? [{ type: "text" as const, text: message.content }]
					: []),
			],
		});
	};

	useSendAsked({
		asked,
		free:
			useOnline() &&
			!busy &&
			openChat.loading === "idle" &&
			!pictures.state.busy,
		onSent: onAsked,
		send: (content) => send({ role: "user", content }),
	});

	const retry = () => {
		if (!requireConnection()) {
			return;
		}
		clearError();
		regenerate().catch(() => undefined);
	};

	const newChat = () => {
		stop();
		queued.current = [];
		openChat.fresh();
		setDraft("");
		setTab("chat");
	};

	const reopen = (id: string) => {
		setTab("chat");
		if (id === chatId && openChat.loading !== "error") {
			return;
		}
		stop();
		queued.current = [];
		setDraft("");
		openChat.open(id);
	};

	// The phone sheet closes with the back gesture, like every phone sheet.
	useBackStep(phone, open, onOpenChange);

	const empty = shown.length === 0 && !shownError;
	const talk = empty ? (
		<div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pb-2 *:shrink-0">
			<p className="mt-auto font-medium text-[15px]">What can I do for you?</p>
			<p className="text-[13px] text-muted-foreground">
				I can search the directory, news and posts, compare tools, read a link,
				post for you and edit your profile.
			</p>
			<div className="flex flex-wrap gap-2">
				{STARTERS.map((starter) => (
					<button
						className="inline-flex h-9 items-center rounded-full bg-muted px-3.5 text-[14px] text-foreground outline-none transition-colors hover:bg-muted/70 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
						disabled={busy || pictures.state.busy}
						key={starter.label}
						onClick={() => send({ role: "user", content: starter.prompt })}
						type="button"
					>
						{starter.label}
					</button>
				))}
			</div>
		</div>
	) : (
		<AgentActionsContext.Provider value={actions}>
			<AgentChat
				className="un-agent-chat min-h-0 flex-1"
				error={shownError}
				imageComponent={NextAgentImage}
				messages={shown}
				onRetry={retry}
				onSend={send}
				onStop={stop}
				slots={SLOTS}
				status={status}
			/>
		</AgentActionsContext.Provider>
	);
	// One field for the empty and the running chat, so the first question does
	// not take the cursor away, and a look at another tab keeps the words.
	const conversation = (
		<>
			{talk}
			<Composer
				onChange={setDraft}
				onSend={send}
				onStop={stop}
				status={status}
				value={draft}
			/>
		</>
	);
	let view =
		openChat.loading === "idle" ? (
			conversation
		) : (
			<ChatLoading
				failed={openChat.loading === "error"}
				onNewChat={newChat}
				onRetry={openChat.retry}
			/>
		);
	if (tab === "activity") {
		view = <ActivityList />;
	} else if (tab === "history") {
		view = (
			<HistoryList
				activeId={chatId}
				onDeleted={(id) => {
					if (id === chatId) {
						newChat();
						setTab("history");
					}
				}}
				onOpen={reopen}
			/>
		);
	}
	const body = (
		// The chat scrolls and takes swipes itself; the drawer moves by its header.
		<div
			className="flex min-h-0 flex-1 flex-col"
			data-base-ui-swipe-ignore=""
			{...(tab === "chat" ? pictures.targetProps : {})}
		>
			<PageContextProvider value={pageContext.state}>
				<ChatPicturesContext.Provider value={pictures.state}>
					{view}
				</ChatPicturesContext.Provider>
			</PageContextProvider>
		</div>
	);

	const header = (
		<header className="flex h-14 shrink-0 items-center gap-2 px-4">
			<h2 className="sr-only" id={titleId}>
				Ask Update Night
			</h2>
			<SlidingTabs
				active={tab}
				label="Agent view"
				onChoose={(value) => setTab(value as AgentTab)}
				tabs={TABS}
			/>
			<div className="ml-auto flex shrink-0 items-center">
				<PopoverDrawer>
					<PopoverDrawerTrigger
						aria-label="Agent settings"
						className={iconButton}
					>
						<SlidersHorizontal aria-hidden="true" />
					</PopoverDrawerTrigger>
					<PopoverDrawerContent
						align="end"
						aria-label="Agent settings"
						className="un-agent-surface w-72 rounded-[calc(var(--radius)+6px)] shadow-none ring-0"
					>
						<AskSetting />
					</PopoverDrawerContent>
				</PopoverDrawer>
				<button
					aria-label="New chat"
					className={iconButton}
					onClick={newChat}
					type="button"
				>
					<SquarePen aria-hidden="true" />
				</button>
				<button
					aria-label="Close"
					className={iconButton}
					onClick={() => onOpenChange(false)}
					type="button"
				>
					<X aria-hidden="true" />
				</button>
			</div>
		</header>
	);

	if (phone) {
		return (
			<DrawerPrimitive.Root onOpenChange={onOpenChange} open={open}>
				<PhoneDrawerContent
					aria-labelledby={titleId}
					bare
					className="un-agent-panel"
					popupClassName="h-[50dvh]"
				>
					<DrawerPrimitive.Description className="sr-only">
						Chat with the Update Night agent and see what it changed for you.
					</DrawerPrimitive.Description>
					{header}
					{body}
				</PhoneDrawerContent>
			</DrawerPrimitive.Root>
		);
	}

	return (
		// biome-ignore lint/a11y/noNoninteractiveElementInteractions: the dialog hears Escape from the controls inside it, and closes
		<section
			aria-labelledby={titleId}
			className="un-agent-popup un-agent-panel un-agent-surface flex flex-col overflow-hidden"
			data-open={open}
			data-testid="agent-popup"
			inert={!open}
			onKeyDown={(event) => {
				// Escape in a portalled dialog of a card bubbles here too; only
				// one pressed inside the panel itself closes it.
				if (
					event.key === "Escape" &&
					!event.defaultPrevented &&
					event.currentTarget.contains(event.target as Node)
				) {
					event.preventDefault();
					onOpenChange(false);
				}
			}}
			ref={panel}
			role="dialog"
		>
			{header}
			{body}
		</section>
	);
}
