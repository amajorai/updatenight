"use client";

import { useTimeZone } from "@updatenight/ui/components/time-zone";
import { cn } from "@updatenight/ui/lib/utils";
import type { ChatStatus, UIMessage } from "ai";
import type React from "react";
import {
	memo,
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { AssistantParts } from "./message-list-assistant-parts";
import { MessageToolbar } from "./message-list-toolbar";
import {
	formatTimestamp,
	getLastAssistantHasContent,
	getLastUserMessageId,
	getTextFromParts,
	groupMessagesIntoTurns,
	normalizeMessages,
	type ToolRendererProps,
} from "./message-list-utils";
import { SpiralLoader } from "./spiral-loader";
import { ToolRenderer as DefaultToolRenderer } from "./tools/tool-renderer";
import { ToolRowBase } from "./tools/tool-row-base";
import type { CustomToolRendererProps } from "./types";
import { UserMessage } from "./user-message";

export interface MessageListProps {
	className?: string;
	classNames?: {
		userMessage?: string;
	};
	/** When true (default) clicking an image in a user message opens the lightbox. */
	enableImagePreview?: boolean;
	/** Where the scroll container starts on mount: "bottom" (default) or "top". */
	initialScrollBehavior?: "bottom" | "top";
	messages: UIMessage[];
	showCopyToolbar?: boolean;
	slots?: {
		UserMessage?: React.ComponentType<{
			message: UIMessage;
			className?: string;
			enableImagePreview?: boolean;
		}>;
		ToolRenderer?: React.ComponentType<ToolRendererProps>;
	};
	status: ChatStatus;
	suppressQuestionTool?: boolean;
	toolRenderers?: Record<string, React.ComponentType<CustomToolRendererProps>>;
}

const SCROLL_THRESHOLD = 80;

export const MessageList = memo(function MessageList({
	messages,
	status,
	className,
	showCopyToolbar = true,
	suppressQuestionTool = false,
	initialScrollBehavior = "bottom",
	enableImagePreview = true,
	slots,
	classNames,
	toolRenderers,
}: MessageListProps) {
	const chatContainerRef = useRef<HTMLDivElement>(null);
	const contentWrapperRef = useRef<HTMLDivElement>(null);
	const chatContainerObserverRef = useRef<ResizeObserver | null>(null);
	const shouldAutoScrollRef = useRef(true);
	const prevScrollTopRef = useRef(0);
	const lastMessageIdRef = useRef<string | null>(messages.at(-1)?.id ?? null);
	const assistantSpaceActiveRef = useRef(false);
	const [activeCopyId, setActiveCopyId] = useState<string | null>(null);
	const [isMounted, setIsMounted] = useState(false);

	const CustomUserMessage = slots?.UserMessage || UserMessage;
	const CustomToolRenderer = slots?.ToolRenderer || DefaultToolRenderer;

	const markCopied = useCallback((id: string) => {
		setActiveCopyId(id);
	}, []);

	useEffect(() => {
		setIsMounted(true);
	}, []);

	useEffect(() => {
		const handlePointerDown = () => {
			setActiveCopyId(null);
		};
		window.addEventListener("pointerdown", handlePointerDown);
		return () => window.removeEventListener("pointerdown", handlePointerDown);
	}, []);

	const isStreaming = status === "streaming" || status === "submitted";

	const containerRefCallback = useCallback((el: HTMLDivElement | null) => {
		(
			chatContainerRef as React.MutableRefObject<HTMLDivElement | null>
		).current = el;

		if (chatContainerObserverRef.current) {
			chatContainerObserverRef.current.disconnect();
			chatContainerObserverRef.current = null;
		}
		if (el) {
			el.style.setProperty("--chat-container-height", `${el.clientHeight}px`);
			const observer = new ResizeObserver((entries) => {
				const height = entries[0]?.contentRect.height ?? 0;
				el.style.setProperty("--chat-container-height", `${height}px`);
			});
			observer.observe(el);
			chatContainerObserverRef.current = observer;
		}
	}, []);

	useEffect(
		() => () => {
			if (chatContainerObserverRef.current) {
				chatContainerObserverRef.current.disconnect();
			}
		},
		[]
	);

	const scrollToBottomInstant = useCallback(() => {
		const container = chatContainerRef.current;
		if (!container) {
			return;
		}
		container.scrollTop = container.scrollHeight;
	}, []);

	const scrollToBottomSettled = useCallback(() => {
		let rafOne = 0;
		let rafTwo = 0;
		scrollToBottomInstant();
		rafOne = requestAnimationFrame(() => {
			scrollToBottomInstant();
			rafTwo = requestAnimationFrame(() => {
				scrollToBottomInstant();
			});
		});
		return () => {
			cancelAnimationFrame(rafOne);
			cancelAnimationFrame(rafTwo);
		};
	}, [scrollToBottomInstant]);

	const isAtBottom = useCallback(() => {
		const container = chatContainerRef.current;
		if (!container) {
			return true;
		}
		return (
			container.scrollHeight - container.scrollTop - container.clientHeight <
			SCROLL_THRESHOLD
		);
	}, []);

	const handleScroll = useCallback(() => {
		const container = chatContainerRef.current;
		if (!container) {
			return;
		}

		const currentScrollTop = container.scrollTop;
		const prevScrollTop = prevScrollTopRef.current;
		prevScrollTopRef.current = currentScrollTop;

		if (currentScrollTop < prevScrollTop) {
			shouldAutoScrollRef.current = false;
			return;
		}
		shouldAutoScrollRef.current = isAtBottom();
	}, [isAtBottom]);

	useLayoutEffect(() => {
		const container = chatContainerRef.current;
		const contentWrapper = contentWrapperRef.current;
		if (!(container && contentWrapper)) {
			return;
		}

		if (initialScrollBehavior === "top") {
			container.scrollTop = 0;
			shouldAutoScrollRef.current = false;
		} else {
			container.scrollTop = container.scrollHeight;
			shouldAutoScrollRef.current = true;
		}

		let lastContentHeight = contentWrapper.getBoundingClientRect().height;
		let prevScrollHeight = container.scrollHeight;

		const resizeObserver = new ResizeObserver(() => {
			const newContentHeight = contentWrapper.getBoundingClientRect().height;
			if (newContentHeight === lastContentHeight) {
				return;
			}
			lastContentHeight = newContentHeight;

			if (!shouldAutoScrollRef.current) {
				const newScrollHeight = container.scrollHeight;
				if (newScrollHeight !== prevScrollHeight && prevScrollHeight > 0) {
					const delta = newScrollHeight - prevScrollHeight;
					container.scrollTop += delta;
				}
			}
			prevScrollHeight = container.scrollHeight;
		});

		resizeObserver.observe(contentWrapper);
		return () => resizeObserver.disconnect();
	}, [initialScrollBehavior]);

	const normalizedMessages = useMemo(
		() => normalizeMessages(messages),
		[messages]
	);
	const lastMessage = normalizedMessages.at(-1);
	const lastMessageId = lastMessage?.id ?? null;
	const lastMessageRole = lastMessage?.role ?? null;
	const lastUserMessageId = useMemo(
		() => getLastUserMessageId(normalizedMessages),
		[normalizedMessages]
	);

	const lastUserMessageIdRef = useRef(lastUserMessageId);
	const pendingPlanningScrollUserIdRef = useRef<string | null>(null);
	useLayoutEffect(() => {
		if (
			lastUserMessageId &&
			lastUserMessageId !== lastUserMessageIdRef.current
		) {
			shouldAutoScrollRef.current = true;
			pendingPlanningScrollUserIdRef.current = lastUserMessageId;
			const cancel = scrollToBottomSettled();
			lastUserMessageIdRef.current = lastUserMessageId;
			return cancel;
		}
	}, [lastUserMessageId, scrollToBottomSettled]);

	const planningLabel = "Processing...";
	const turns = useMemo(
		() => groupMessagesIntoTurns(normalizedMessages),
		[normalizedMessages]
	);
	const showPlanning = useMemo(() => {
		const lastMsg = normalizedMessages.at(-1);
		if (!lastMsg) {
			return false;
		}
		const lastTurn = turns.at(-1);
		const hasAssistant = Boolean(lastTurn && lastTurn.assistantMsgs.length > 0);
		if (lastMsg.role === "user" && !hasAssistant) {
			return true;
		}
		return isStreaming && !getLastAssistantHasContent(normalizedMessages);
	}, [isStreaming, normalizedMessages, turns]);
	const isNewAssistantMessage =
		lastMessageRole === "assistant" &&
		Boolean(lastMessageId) &&
		lastMessageId !== lastMessageIdRef.current;
	const showAssistantBreathingSpace =
		showPlanning || assistantSpaceActiveRef.current || isNewAssistantMessage;

	useEffect(() => {
		if (
			lastMessageRole === "assistant" &&
			lastMessageId &&
			lastMessageId !== lastMessageIdRef.current
		) {
			assistantSpaceActiveRef.current = true;
		}
		if (lastMessageRole === "user") {
			assistantSpaceActiveRef.current = false;
		}
		lastMessageIdRef.current = lastMessageId;
	}, [lastMessageId, lastMessageRole]);

	useLayoutEffect(() => {
		if (!(showPlanning && lastUserMessageId)) {
			return;
		}
		if (pendingPlanningScrollUserIdRef.current !== lastUserMessageId) {
			return;
		}
		const cancel = scrollToBottomSettled();
		pendingPlanningScrollUserIdRef.current = null;
		return cancel;
	}, [lastUserMessageId, showPlanning, scrollToBottomSettled]);

	const now = new Date();
	const { zone } = useTimeZone();

	return (
		<div
			className={cn(
				"an-message-list min-h-0 flex-1 overflow-y-auto",
				className
			)}
			onScroll={handleScroll}
			ref={containerRefCallback}
		>
			<div className="mx-auto max-w-an px-4 py-6" ref={contentWrapperRef}>
				<div className="space-y-2">
					{turns.map((turn, turnIndex) => {
						const isLastTurn = turnIndex === turns.length - 1;
						const turnKey = turn.userMsg?.id ?? `turn-${turnIndex}`;

						return (
							<div className="relative space-y-2" key={turnKey}>
								{turn.userMsg &&
									(() => {
										const text = getTextFromParts(
											turn.userMsg?.parts ?? [],
											""
										);
										const hasParts = (turn.userMsg?.parts ?? []).length > 0;
										if (!(text || hasParts)) {
											return null;
										}
										const userCreatedAt = (
											turn.userMsg as { createdAt?: Date | string }
										)?.createdAt;
										const userCopyKey = `user-${turn.userMsg.id}`;
										const userCopyVisible = activeCopyId === userCopyKey;
										const userTimestamp =
											isMounted && userCreatedAt
												? formatTimestamp(new Date(userCreatedAt), now, zone)
												: undefined;
										const showUserToolbar =
											(showCopyToolbar && Boolean(text)) ||
											Boolean(userTimestamp);
										return (
											<div className="group/user-message">
												<CustomUserMessage
													className={classNames?.userMessage}
													enableImagePreview={enableImagePreview}
													message={turn.userMsg}
												/>
												{showUserToolbar && (
													<MessageToolbar
														alignClass="justify-end"
														heightClass="h-[28px]"
														hoverClass="group-hover/user-message:opacity-100 group-hover/user-message:pointer-events-auto"
														isVisible={userCopyVisible}
														onCopied={() => markCopied(userCopyKey)}
														text={showCopyToolbar ? text : ""}
														timestamp={userTimestamp}
													/>
												)}
											</div>
										);
									})()}

								{turn.assistantMsgs.length > 0 &&
									!(isLastTurn && showPlanning) &&
									(() => {
										const assistantText = getTextFromParts(
											turn.assistantMsgs.flatMap((msg) => msg.parts ?? []),
											"\n\n"
										);
										const isTurnStreaming = isStreaming && isLastTurn;
										const showToolbar =
											showCopyToolbar &&
											Boolean(assistantText.trim()) &&
											!isTurnStreaming;
										const copyKey = `assistant-${turnKey}-all`;
										const toolbarText = showCopyToolbar ? assistantText : "";

										return (
											<div className="group/assistant-turn">
												<div className="flex flex-col gap-3">
													{turn.assistantMsgs.map((msg, i) => {
														const isLastMsg =
															isLastTurn && i === turn.assistantMsgs.length - 1;
														return (
															<AssistantParts
																isLast={isLastMsg}
																isStreaming={isStreaming}
																key={msg.id}
																msg={msg}
																suppressQuestionTool={suppressQuestionTool}
																ToolRendererComponent={CustomToolRenderer}
																toolRenderers={toolRenderers}
															/>
														);
													})}
												</div>
												{(showToolbar || activeCopyId === copyKey) && (
													<MessageToolbar
														alignClass="justify-start"
														heightClass="h-[48px] flex items-start w-full"
														hoverClass="group-hover/assistant-turn:opacity-100 group-hover/assistant-turn:pointer-events-auto"
														isVisible={
															showToolbar ? activeCopyId === copyKey : true
														}
														onCopied={() => markCopied(copyKey)}
														text={toolbarText}
													/>
												)}
											</div>
										);
									})()}

								{isLastTurn && showPlanning && (
									<ToolRowBase
										completeLabel="Done"
										icon={<SpiralLoader size={12} />}
										isAnimating={true}
										shimmerLabel={planningLabel}
									/>
								)}
							</div>
						);
					})}
				</div>
				{showAssistantBreathingSpace && (
					<div
						aria-hidden="true"
						className="mx-auto min-h-[max(140px,24vh)] w-full max-w-an"
					/>
				)}
			</div>
		</div>
	);
});
