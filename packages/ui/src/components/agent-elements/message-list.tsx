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
	getLastUserMessageId,
	getTextFromParts,
	groupMessagesIntoTurns,
	isAnswerPending,
	normalizeMessages,
	questionScrollTop,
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
	const chatContainerObserverRef = useRef<ResizeObserver | null>(null);
	const lastMessageIdRef = useRef<string | null>(messages.at(-1)?.id ?? null);
	const opensWithQuestionRef = useRef(messages.at(-1)?.role === "user");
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

	const scrollToQuestion = useCallback(() => {
		const container = chatContainerRef.current;
		const question = [
			...(container?.querySelectorAll("[data-chat-question]") ?? []),
		].at(-1);
		if (!(container && question)) {
			return;
		}
		const box = question.getBoundingClientRect();
		container.scrollTop = questionScrollTop({
			height: box.height,
			room: container.clientHeight,
			top:
				box.top - container.getBoundingClientRect().top + container.scrollTop,
		});
	}, []);

	const scrollToQuestionSettled = useCallback(() => {
		let rafOne = 0;
		let rafTwo = 0;
		scrollToQuestion();
		rafOne = requestAnimationFrame(() => {
			scrollToQuestion();
			rafTwo = requestAnimationFrame(() => {
				scrollToQuestion();
			});
		});
		return () => {
			cancelAnimationFrame(rafOne);
			cancelAnimationFrame(rafTwo);
		};
	}, [scrollToQuestion]);

	// Only a new question scrolls. While an answer comes in the text stays where
	// it is, so it can be read from its start, or anywhere above.
	useLayoutEffect(() => {
		// The first question of a chat brings the list with it.
		if (opensWithQuestionRef.current) {
			return scrollToQuestionSettled();
		}
		const container = chatContainerRef.current;
		if (container) {
			container.scrollTop =
				initialScrollBehavior === "top" ? 0 : container.scrollHeight;
		}
	}, [initialScrollBehavior, scrollToQuestionSettled]);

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
			pendingPlanningScrollUserIdRef.current = lastUserMessageId;
			const cancel = scrollToQuestionSettled();
			lastUserMessageIdRef.current = lastUserMessageId;
			return cancel;
		}
	}, [lastUserMessageId, scrollToQuestionSettled]);

	const planningLabel = "Processing...";
	const turns = useMemo(
		() => groupMessagesIntoTurns(normalizedMessages),
		[normalizedMessages]
	);
	const showPlanning = useMemo(
		() => isAnswerPending(normalizedMessages, isStreaming),
		[isStreaming, normalizedMessages]
	);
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
		const cancel = scrollToQuestionSettled();
		pendingPlanningScrollUserIdRef.current = null;
		return cancel;
	}, [lastUserMessageId, scrollToQuestionSettled, showPlanning]);

	const now = new Date();
	const { zone } = useTimeZone();

	return (
		<div
			className={cn(
				"an-message-list min-h-0 flex-1 overflow-y-auto",
				className
			)}
			ref={containerRefCallback}
		>
			<div className="mx-auto max-w-an px-4 py-6">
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
											<div className="group/user-message" data-chat-question="">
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
						className="mx-auto min-h-[calc(var(--chat-container-height,40vh)*0.6)] w-full max-w-an"
					/>
				)}
			</div>
		</div>
	);
});
