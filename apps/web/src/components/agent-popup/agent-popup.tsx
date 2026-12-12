"use client";

import { useChat } from "@ai-sdk/react";
import { useQueryClient } from "@tanstack/react-query";
import { AgentChat } from "@updatenight/ui/components/agent-elements/agent-chat";
import { ToolRenderer } from "@updatenight/ui/components/agent-elements/tools/tool-renderer";
import {
	Drawer,
	DrawerContent,
	DrawerDescription,
	DrawerTitle,
} from "@updatenight/ui/components/drawer";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@updatenight/ui/components/popover";
import { DefaultChatTransport } from "ai";
import { SlidersHorizontal, SquarePen, X } from "lucide-react";
import {
	type ComponentProps,
	useCallback,
	useEffect,
	useId,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import { SlidingTabs } from "@/src/components/motion/sliding-tabs";
import { NextAgentImage } from "@/src/components/next-agent-image";
import { describeChatError } from "@/src/lib/ai-chat-error";
import { requireConnection } from "@/src/lib/offline/use-online";
import { ACTIVITY_QUERY_KEY, ActivityList, AskSetting } from "./activity-list";
import {
	type ActionResult,
	actionResultParts,
	isActionResultMessage,
	isWaitingForApproval,
	PENDING_ACTION_TOOL,
	type PendingAction,
	parsePendingAction,
	parseSettledStore,
	putSettled,
	SETTLED_STORAGE_KEY,
	type SettledAction,
	type SettledStore,
	shouldTellModel,
	withPendingActionParts,
} from "./agent-actions";
import { agentChatUrl } from "./agent-api";
import { AgentActionsContext, ApproveCard } from "./approve-card";
import { Composer, ComposerSlot } from "./composer";

export type AgentTab = "chat" | "activity";

const TABS = [
	{ value: "chat", label: "Chat", href: "?agent=open" },
	{ value: "activity", label: "Activity", href: "?agent=activity" },
] as const;

/** Each starter sends a real prompt the agent can act on. */
const STARTERS = [
	{
		label: "Post an update",
		prompt:
			"Help me post an update. Ask me what I want to share, then draft the post for me to approve.",
	},
	{ label: "Find tools I saved", prompt: "Find the tools I saved." },
	{
		label: "Change my profile name",
		prompt: "I want to change my profile display name.",
	},
] as const;

export const PHONE_QUERY = "(max-width: 639.98px)";

function useMediaQuery(query: string): boolean {
	return useSyncExternalStore(
		(onChange) => {
			const list = window.matchMedia(query);
			list.addEventListener("change", onChange);
			return () => list.removeEventListener("change", onChange);
		},
		() => window.matchMedia(query).matches,
		() => false
	);
}

type Slots = NonNullable<ComponentProps<typeof AgentChat>["slots"]>;
type SlotToolProps = ComponentProps<NonNullable<Slots["ToolRenderer"]>>;

/** Pending actions draw as approve cards, every other tool as before. */
function PopupToolRenderer(props: SlotToolProps) {
	if (props.part.type === PENDING_ACTION_TOOL) {
		const action = parsePendingAction(props.part.output);
		return action ? <ApproveCard action={action} /> : null;
	}
	return <ToolRenderer {...(props as ComponentProps<typeof ToolRenderer>)} />;
}

const SLOTS: Partial<Slots> = {
	InputBar: ComposerSlot,
	ToolRenderer: PopupToolRenderer,
};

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
	/** Where focus goes back when the popup closes. */
	onActivity: (state: { waiting: boolean; working: boolean }) => void;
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
	onActivity,
	onOpenChange,
	open,
	tabRequest,
}: AgentPopupProps) {
	const phone = useMediaQuery(PHONE_QUERY);
	const titleId = useId();
	const queryClient = useQueryClient();
	const [tab, setTab] = useState<AgentTab>("chat");
	const [draft, setDraft] = useState("");
	const { settled, settle } = useSettledStore();
	const transport = useMemo(
		() =>
			new DefaultChatTransport({
				api: agentChatUrl(),
				credentials: "include",
			}),
		[]
	);
	const {
		clearError,
		error,
		messages,
		sendMessage,
		setMessages,
		status,
		stop,
	} = useChat({ transport });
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
		}
	}, [tabRequest]);

	const busy = status === "streaming" || status === "submitted";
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
		sendMessage({ text: message.content });
	};

	const newChat = () => {
		stop();
		queued.current = [];
		setMessages([]);
		clearError();
		setDraft("");
		setTab("chat");
	};

	// The phone sheet closes with the back gesture: opening it adds a history
	// entry, and closing it any other way takes that entry off again. The
	// entry comes off only once the sheet is really closed, not when this
	// effect merely runs again (React's dev double run, a new callback):
	// going back then would land in the new listener and close the sheet.
	const sheetOpen = useRef(false);
	sheetOpen.current = phone && open;
	useEffect(() => {
		if (!(phone && open)) {
			return;
		}
		if (!window.history.state?.unAgentSheet) {
			window.history.pushState(
				{ ...window.history.state, unAgentSheet: true },
				""
			);
		}
		const onPop = () => onOpenChange(false);
		window.addEventListener("popstate", onPop);
		return () => {
			window.removeEventListener("popstate", onPop);
			window.setTimeout(() => {
				if (!sheetOpen.current && window.history.state?.unAgentSheet) {
					window.history.back();
				}
			}, 0);
		};
	}, [onOpenChange, open, phone]);

	const empty = shown.length === 0 && !shownError;
	const chat = empty ? (
		<>
			<div className="flex min-h-0 flex-1 flex-col justify-end gap-3 px-4 pb-2">
				<p className="font-medium text-[15px]">What can I do for you?</p>
				<p className="text-[13px] text-muted-foreground">
					I can post for you, find what you saved and edit your profile.
				</p>
				<div className="flex flex-wrap gap-2">
					{STARTERS.map((starter) => (
						<button
							className="inline-flex h-9 items-center rounded-full bg-muted px-3.5 text-[14px] text-foreground outline-none transition-colors hover:bg-muted/70 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
							disabled={busy}
							key={starter.label}
							onClick={() => send({ role: "user", content: starter.prompt })}
							type="button"
						>
							{starter.label}
						</button>
					))}
				</div>
			</div>
			<Composer
				onChange={setDraft}
				onSend={send}
				onStop={stop}
				status={status}
				value={draft}
			/>
		</>
	) : (
		<AgentActionsContext.Provider value={actions}>
			<AgentChat
				className="un-agent-chat min-h-0 flex-1"
				error={shownError}
				imageComponent={NextAgentImage}
				messages={shown}
				onSend={send}
				onStop={stop}
				slots={SLOTS}
				status={status}
			/>
		</AgentActionsContext.Provider>
	);
	const body = (
		<div className="flex min-h-0 flex-1 flex-col" data-vaul-no-drag="">
			{tab === "activity" ? <ActivityList /> : chat}
		</div>
	);

	const header = (
		<header className="flex h-14 shrink-0 items-center gap-2 px-4">
			<h2
				className="min-w-0 flex-1 truncate font-medium text-[15px]"
				id={titleId}
			>
				Ask Update Night
			</h2>
			<SlidingTabs
				active={tab}
				label="Agent view"
				onChoose={(value) => setTab(value as AgentTab)}
				tabs={TABS}
			/>
			<div className="flex shrink-0 items-center">
				<Popover>
					<PopoverTrigger aria-label="Agent settings" className={iconButton}>
						<SlidersHorizontal aria-hidden="true" />
					</PopoverTrigger>
					<PopoverContent
						align="end"
						className="un-agent-surface w-72 rounded-[calc(var(--radius)+6px)] shadow-none ring-0"
					>
						<AskSetting />
					</PopoverContent>
				</Popover>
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
			<Drawer onOpenChange={onOpenChange} open={open}>
				<DrawerContent className="un-agent-sheet overflow-hidden rounded-[22px] p-0 before:rounded-[22px] before:border-0 before:shadow-none data-[vaul-drawer-direction=bottom]:mt-0 data-[vaul-drawer-direction=bottom]:h-[50dvh] data-[vaul-drawer-direction=bottom]:max-h-[50dvh]">
					<DrawerTitle className="sr-only">Ask Update Night</DrawerTitle>
					<DrawerDescription className="sr-only">
						Chat with the Update Night agent and see what it changed for you.
					</DrawerDescription>
					<div className="un-agent-panel flex min-h-0 flex-1 flex-col">
						{header}
						{body}
					</div>
				</DrawerContent>
			</Drawer>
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
