"use client";

import { useChat } from "@ai-sdk/react";
import { Button, buttonVariants } from "@updatenight/ui/components/button";
import {
	Sheet,
	SheetContent,
	SheetDescription,
	SheetTitle,
} from "@updatenight/ui/components/sheet";
import { DefaultChatTransport } from "ai";
import { Fingerprint, PanelRight, Sparkles } from "lucide-react";
import Link from "next/link";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { AgentActivityPanel } from "@/src/components/agent-activity-panel";
import { NextAgentImage } from "@/src/components/next-agent-image";
import { ConnectionNotice } from "@/src/components/offline/offline-indicator";
import type {
	AgentActivityCompletion,
	AgentActivityItem,
} from "@/src/lib/agent-activity";
import {
	addAgentActivityItem,
	completeAgentActivityItem,
	createAgentActivityItem,
	getAgentActivityStorageKey,
	parseAgentActivity,
} from "@/src/lib/agent-activity";
import {
	CHAT_SIGN_IN_MESSAGE,
	describeChatError,
} from "@/src/lib/ai-chat-error";
import { authClient } from "@/src/lib/auth-client";
import { requireConnection } from "@/src/lib/offline/use-online";

const signInHref = `/login?redirect=${encodeURIComponent("/ai")}`;

const AgentChat = lazy(() =>
	import("@updatenight/ui/components/agent-elements/agent-chat").then((m) => ({
		default: m.AgentChat,
	}))
);

const agentId = "updatenight-ai";
const agentActivityStorageKey = getAgentActivityStorageKey(agentId);

export default function AiPage() {
	const [activity, setActivity] = useState<AgentActivityItem[]>([]);
	const [storageReady, setStorageReady] = useState(false);
	const [storageAvailable, setStorageAvailable] = useState(true);
	const [desktopPanelOpen, setDesktopPanelOpen] = useState(true);
	const [mobilePanelOpen, setMobilePanelOpen] = useState(false);
	const pendingActivityId = useRef<string | null>(null);

	const settlePendingActivity = (completion: AgentActivityCompletion) => {
		const id = pendingActivityId.current;
		if (!id) {
			return;
		}
		pendingActivityId.current = null;
		setActivity((current) =>
			completeAgentActivityItem(
				current,
				id,
				new Date().toISOString(),
				completion
			)
		);
	};

	const { error, messages, sendMessage, status, stop } = useChat({
		transport: new DefaultChatTransport({
			api: `${process.env.NEXT_PUBLIC_SERVER_URL}/ai`,
			credentials: "include",
		}),
		onFinish: ({ isAbort, isDisconnect, isError }) => {
			if (isAbort) {
				settlePendingActivity({ kind: "failed", reason: "stopped" });
				return;
			}
			if (isDisconnect || isError) {
				settlePendingActivity({ kind: "failed", reason: "request-failed" });
				return;
			}
			settlePendingActivity({ kind: "completed" });
		},
		onError: () => {
			settlePendingActivity({ kind: "failed", reason: "request-failed" });
		},
	});

	// AI chat is for members. A visitor sees why and a sign-in link up front,
	// and a failed request shows a plain sentence, never the raw answer body.
	const { data: session, isPending: sessionPending } = authClient.useSession();
	const chatError = useMemo(
		() => (error ? describeChatError(error) : null),
		[error]
	);
	const shownError = useMemo(
		() => (chatError ? new Error(chatError.message) : undefined),
		[chatError]
	);
	const askSignIn =
		!(sessionPending || session?.user) || Boolean(chatError?.signIn);

	useEffect(() => {
		try {
			setActivity(
				parseAgentActivity(window.localStorage.getItem(agentActivityStorageKey))
			);
		} catch {
			setStorageAvailable(false);
		}
		setStorageReady(true);
	}, []);

	useEffect(() => {
		if (!storageReady) {
			return;
		}
		try {
			window.localStorage.setItem(
				agentActivityStorageKey,
				JSON.stringify(activity)
			);
		} catch {
			setStorageAvailable(false);
		}
	}, [activity, storageReady]);

	const handleSend = async (message: { role: "user"; content: string }) => {
		if (!requireConnection()) {
			return;
		}
		const id = window.crypto.randomUUID();
		pendingActivityId.current = id;
		setActivity((current) =>
			addAgentActivityItem(
				current,
				createAgentActivityItem(id, message.content, new Date().toISOString())
			)
		);
		try {
			await sendMessage({ text: message.content });
		} catch {
			settlePendingActivity({ kind: "failed", reason: "request-failed" });
		}
	};

	const clearActivity = () => setActivity([]);
	const panelProps = {
		activity,
		onClear: clearActivity,
		storageAvailable,
	};

	return (
		<div className="flex h-full min-h-0 min-w-0">
			<section className="flex min-h-0 min-w-0 flex-1 flex-col">
				<header className="flex shrink-0 items-center justify-between gap-4 border-border border-b px-5 py-3">
					<div className="flex min-w-0 items-center gap-3">
						<div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-frame text-foreground/70">
							<Sparkles aria-hidden="true" className="size-4" />
						</div>
						<div className="min-w-0">
							<h1 className="truncate font-medium text-[15px]">AI chat</h1>
							<p className="truncate text-muted-foreground text-xs">
								Ask about tools, skills, and MCP servers
							</p>
						</div>
					</div>
					<div className="flex shrink-0 items-center gap-2">
						{!desktopPanelOpen && (
							<Button
								className="hidden lg:inline-flex"
								onClick={() => setDesktopPanelOpen(true)}
								variant="outline"
							>
								<PanelRight aria-hidden="true" />
								Agent details
							</Button>
						)}
						<Button
							aria-expanded={mobilePanelOpen}
							aria-haspopup="dialog"
							className="lg:hidden"
							onClick={() => setMobilePanelOpen(true)}
							variant="outline"
						>
							<Fingerprint aria-hidden="true" />
							Agent
						</Button>
					</div>
				</header>
				<ConnectionNotice className="mx-4 mt-3" what="AI chat" />
				{askSignIn ? (
					<div
						className="mx-4 mt-3 flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2"
						data-testid="ai-sign-in-notice"
						role="status"
					>
						<p className="min-w-0 text-muted-foreground text-sm">
							{CHAT_SIGN_IN_MESSAGE}
						</p>
						<Link className={buttonVariants({ size: "sm" })} href={signInHref}>
							Sign in
						</Link>
					</div>
				) : null}
				<div className="min-h-0 flex-1">
					<Suspense>
						<AgentChat
							className="h-full px-4 py-4"
							emptyStatePosition="center"
							error={shownError}
							imageComponent={NextAgentImage}
							messages={messages}
							onSend={handleSend}
							onStop={stop}
							status={status}
							suggestions={[
								{
									id: "1",
									label: "What's new today?",
									value: "What's new today?",
								},
								{
									id: "2",
									label: "Summarize recent tools",
									value: "Summarize recent tools",
								},
								{
									id: "3",
									label: "Show trending MCPs",
									value: "What are the trending MCP servers?",
								},
							]}
						/>
					</Suspense>
				</div>
			</section>

			{desktopPanelOpen && (
				<aside className="hidden w-[min(40%,32rem)] min-w-[320px] shrink-0 border-border/60 border-l lg:block">
					<AgentActivityPanel
						{...panelProps}
						onClose={() => setDesktopPanelOpen(false)}
					/>
				</aside>
			)}

			<Sheet onOpenChange={setMobilePanelOpen} open={mobilePanelOpen}>
				<SheetContent
					className="w-full max-w-none p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-[420px]"
					showCloseButton={false}
				>
					<SheetTitle className="sr-only">Agent details</SheetTitle>
					<SheetDescription className="sr-only">
						Activity, access, usage, and data details for Update Night AI.
					</SheetDescription>
					<AgentActivityPanel
						{...panelProps}
						onClose={() => setMobilePanelOpen(false)}
					/>
				</SheetContent>
			</Sheet>
		</div>
	);
}
