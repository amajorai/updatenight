"use client";

import { IconCheck, IconCopy } from "@tabler/icons-react";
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
import { ErrorMessage } from "./error-message";
import { Markdown } from "./markdown";
import { SpiralLoader } from "./spiral-loader";
import { ToolRenderer as DefaultToolRenderer } from "./tools/tool-renderer";
import { ToolRowBase } from "./tools/tool-row-base";
import type { CustomToolRendererProps } from "./types";
import { UserMessage } from "./user-message";
import { cn } from "./utils/cn";
import { normalizeAssistantToolParts } from "./utils/tool-part-normalizer";

export interface MessageListProps {
	className?: string;
	classNames?: {
		userMessage?: string;
	};
	enableImagePreview?: boolean;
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
const timeFormatter = new Intl.DateTimeFormat("en-US", {
	hour: "numeric",
	minute: "2-digit",
	hour12: true,
});
const dateFormatter = new Intl.DateTimeFormat("en-US", {
	month: "short",
	day: "numeric",
});

interface ToolPartBase {
	input?: unknown;
	output?: unknown;
	result?: unknown;
	state?: string;
	toolCallId?: string;
	type: string;
	[key: string]: unknown;
}

interface ToolRendererProps {
	chatStatus?: string;
	nestedTools?: ToolPartBase[];
	part: ToolPartBase;
	toolRenderers?: Record<string, React.ComponentType<CustomToolRendererProps>>;
}

function normalizeMessages(messages: UIMessage[]): UIMessage[] {
	let changed = false;
	const normalized = messages.map((message) => {
		if (Array.isArray(message.parts) && message.parts.length > 0) {
			return message;
		}
		const raw = message as { content?: string; text?: string };
		const content = raw.content ?? raw.text;
		if (typeof content !== "string" || !content) {
			return message;
		}
		changed = true;
		return {
			...message,
			parts: [{ type: "text", text: content }],
		} as UIMessage;
	});
	return changed ? normalized : messages;
}

function getLastAssistantHasContent(messages: UIMessage[]) {
	for (let i = messages.length - 1; i >= 0; i -= 1) {
		const msg = messages[i];
		if (msg?.role !== "assistant") {
			continue;
		}
		return (msg.parts ?? []).some((part) => {
			if (isTextPart(part)) {
				return part.text.trim().length > 0;
			}
			return isV5ToolPart(part);
		});
	}
	return false;
}

function getLastUserMessageId(messages: UIMessage[]) {
	for (let i = messages.length - 1; i >= 0; i -= 1) {
		const msg = messages[i];
		if (msg?.role === "user") {
			return msg.id;
		}
	}
	return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

function isTextPart(part: unknown): part is { type: "text"; text: string } {
	return (
		isRecord(part) && part.type === "text" && typeof part.text === "string"
	);
}

function isErrorPart(
	part: unknown
): part is { type: "error"; title?: string; message: string } {
	return (
		isRecord(part) && part.type === "error" && typeof part.message === "string"
	);
}

function isV5ToolPart(part: unknown): part is ToolPartBase {
	if (!isRecord(part)) {
		return false;
	}
	const partType = part.type;
	return (
		partType === "dynamic-tool" ||
		(typeof partType === "string" && partType.startsWith("tool-"))
	);
}

function getTextFromParts(parts: unknown[], joiner: string): string {
	return parts
		.filter(isTextPart)
		.map((part) => part.text)
		.join(joiner);
}

function isSameCalendarDay(a: Date, b: Date): boolean {
	return (
		a.getFullYear() === b.getFullYear() &&
		a.getMonth() === b.getMonth() &&
		a.getDate() === b.getDate()
	);
}

function formatTimestamp(date: Date, now: Date): string {
	if (isSameCalendarDay(date, now)) {
		return timeFormatter.format(date);
	}
	return dateFormatter.format(date);
}

function CopyButton({
	text,
	onCopied,
}: {
	text: string;
	onCopied?: () => void;
}) {
	const [copied, setCopied] = useState(false);
	const copiedTimerRef = useRef<number | null>(null);

	const handleCopy = () => {
		navigator.clipboard.writeText(text);
		setCopied(true);
		if (copiedTimerRef.current) {
			window.clearTimeout(copiedTimerRef.current);
		}
		copiedTimerRef.current = window.setTimeout(() => {
			setCopied(false);
			copiedTimerRef.current = null;
		}, 2000);
		onCopied?.();
	};

	return (
		<button
			className={cn(
				"flex size-6 items-center justify-center rounded-md transition-[background-color,opacity,transform] duration-150 ease-out active:scale-[0.97]",
				"bg-transparent opacity-50 hover:bg-an-foreground/10 hover:opacity-100"
			)}
			onClick={handleCopy}
			onMouseDown={(event) => event.stopPropagation()}
			onPointerDown={(event) => {
				event.stopPropagation();
			}}
			tabIndex={-1}
			type="button"
		>
			<div className="relative h-3.5 w-3.5">
				<IconCopy
					className={cn(
						"absolute inset-0 h-3.5 w-3.5 text-an-foreground-muted transition-[opacity,transform] duration-150 ease-out",
						copied ? "scale-50 opacity-0" : "scale-100 opacity-100"
					)}
				/>
				<IconCheck
					className={cn(
						"absolute inset-0 h-3.5 w-3.5 text-an-foreground-muted transition-[opacity,transform] duration-150 ease-out",
						copied ? "scale-100 opacity-100" : "scale-50 opacity-0"
					)}
				/>
			</div>
		</button>
	);
}

function MessageToolbar({
	text,
	timestamp,
	heightClass,
	hoverClass,
	isVisible,
	alignClass,
	onCopied,
}: {
	text?: string;
	timestamp?: string;
	heightClass: string;
	hoverClass: string;
	isVisible: boolean;
	alignClass: string;
	onCopied?: () => void;
}) {
	return (
		// biome-ignore lint/a11y/noNoninteractiveElementInteractions: toolbar uses pointer events only to stop propagation, not for interaction
		<div
			aria-label="Message actions"
			className={cn(
				"pointer-events-none flex items-center gap-1 pt-1 text-an-foreground-muted/70 text-xs opacity-0 transition-opacity duration-100",
				heightClass,
				alignClass,
				hoverClass,
				isVisible && "pointer-events-auto opacity-100"
			)}
			onMouseDown={(event) => event.stopPropagation()}
			onPointerDown={(event) => event.stopPropagation()}
			role="toolbar"
		>
			{timestamp && <span>{timestamp}</span>}
			{text && <CopyButton onCopied={onCopied} text={text} />}
		</div>
	);
}

function groupMessagesIntoTurns(messages: UIMessage[]) {
	const turns: { userMsg?: UIMessage; assistantMsgs: UIMessage[] }[] = [];
	let current: { userMsg?: UIMessage; assistantMsgs: UIMessage[] } | null =
		null;

	for (const msg of messages) {
		if (msg.role === "user") {
			if (current) {
				turns.push(current);
			}
			current = { userMsg: msg, assistantMsgs: [] };
		} else if (msg.role === "assistant") {
			if (!current) {
				current = { assistantMsgs: [] };
			}
			current.assistantMsgs.push(msg);
		}
	}
	if (current) {
		turns.push(current);
	}
	return turns;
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
												? formatTimestamp(new Date(userCreatedAt), now)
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

interface NestedToolsData {
	nestedToolIds: Set<string>;
	nestedToolsMap: Map<string, ToolPartBase[]>;
}

function buildNestedToolsData(
	parts: unknown[],
	taskPartIds: Set<string>
): NestedToolsData {
	const nestedToolsMap = new Map<string, ToolPartBase[]>();
	const nestedToolIds = new Set<string>();
	for (const part of parts) {
		if (!isV5ToolPart(part)) {
			continue;
		}
		if (part.type === "tool-TaskOutput") {
			continue;
		}
		if (!part.toolCallId?.includes(":")) {
			continue;
		}
		const parentId = part.toolCallId.split(":")[0];
		if (!taskPartIds.has(parentId)) {
			continue;
		}
		const existing = nestedToolsMap.get(parentId);
		if (existing) {
			existing.push(part);
		} else {
			nestedToolsMap.set(parentId, [part]);
		}
		nestedToolIds.add(part.toolCallId);
	}
	return { nestedToolsMap, nestedToolIds };
}

function processToolPart(
	part: ToolPartBase,
	index: number,
	msgId: string,
	isLast: boolean,
	isStreaming: boolean,
	suppressQuestionTool: boolean,
	nestedToolIds: Set<string>,
	nestedToolsMap: Map<string, ToolPartBase[]>,
	ToolRendererComponent: React.ComponentType<ToolRendererProps>,
	toolRenderers:
		| Record<string, React.ComponentType<CustomToolRendererProps>>
		| undefined
): React.ReactNode | null {
	if (suppressQuestionTool && part.type === "tool-Question") {
		return null;
	}
	if (part.toolCallId && nestedToolIds.has(part.toolCallId)) {
		return null;
	}
	const chatStreamingStatus = isLast && isStreaming ? "streaming" : undefined;
	const toolCallId = part.toolCallId;
	const nestedTools =
		(part.type === "tool-Task" || part.type === "tool-Agent") && toolCallId
			? (nestedToolsMap.get(toolCallId) ?? [])
			: undefined;
	return (
		<ToolRendererComponent
			chatStatus={chatStreamingStatus}
			key={part.toolCallId ?? `${msgId}-tool-${index}`}
			nestedTools={nestedTools}
			part={part}
			toolRenderers={toolRenderers}
		/>
	);
}

function buildAssistantElements(
	parts: unknown[],
	msgId: string,
	isLast: boolean,
	isStreaming: boolean,
	suppressQuestionTool: boolean,
	ToolRendererComponent: React.ComponentType<ToolRendererProps>,
	toolRenderers:
		| Record<string, React.ComponentType<CustomToolRendererProps>>
		| undefined
): React.ReactNode[] {
	const taskPartIds = new Set(
		parts
			.filter(
				(p): p is ToolPartBase =>
					isV5ToolPart(p) &&
					(p.type === "tool-Task" || p.type === "tool-Agent") &&
					typeof p.toolCallId === "string"
			)
			.map((p) => p.toolCallId as string)
	);
	const { nestedToolsMap, nestedToolIds } = buildNestedToolsData(
		parts,
		taskPartIds
	);
	const elems: React.ReactNode[] = [];
	let i = 0;
	while (i < parts.length) {
		const part = parts[i];
		if (!part) {
			i++;
			continue;
		}
		if (isV5ToolPart(part) && part.type === "tool-TaskOutput") {
			i++;
			continue;
		}
		if (isTextPart(part)) {
			if (part.text) {
				elems.push(
					<div
						className="group/assistant-text text-[14px]"
						key={`${msgId}-text-${i}`}
					>
						<Markdown
							className="leading-relaxed [&_p]:leading-relaxed"
							content={part.text}
						/>
					</div>
				);
			}
			i++;
			continue;
		}
		if (isErrorPart(part)) {
			elems.push(
				<ErrorMessage
					key={`${msgId}-error-${i}`}
					message={part.message}
					title={part.title}
				/>
			);
			i++;
			continue;
		}
		if (isV5ToolPart(part)) {
			const node = processToolPart(
				part,
				i,
				msgId,
				isLast,
				isStreaming,
				suppressQuestionTool,
				nestedToolIds,
				nestedToolsMap,
				ToolRendererComponent,
				toolRenderers
			);
			if (node) {
				elems.push(node);
			}
			i++;
			continue;
		}
		i++;
	}
	return elems;
}

function AssistantParts({
	msg,
	isLast,
	isStreaming,
	suppressQuestionTool,
	ToolRendererComponent,
	toolRenderers,
}: {
	msg: UIMessage;
	isLast: boolean;
	isStreaming: boolean;
	suppressQuestionTool: boolean;
	ToolRendererComponent: React.ComponentType<ToolRendererProps>;
	toolRenderers?: Record<string, React.ComponentType<CustomToolRendererProps>>;
}) {
	const parts = useMemo(
		() => normalizeAssistantToolParts(msg.parts ?? []) as unknown[],
		[msg.parts]
	);

	const elements = useMemo(
		() =>
			buildAssistantElements(
				parts,
				msg.id,
				isLast,
				isStreaming,
				suppressQuestionTool,
				ToolRendererComponent,
				toolRenderers
			),
		[
			parts,
			msg.id,
			isLast,
			isStreaming,
			suppressQuestionTool,
			ToolRendererComponent,
			toolRenderers,
		]
	);

	if (elements.length > 1) {
		return (
			<div className="group/assistant-turn flex flex-col gap-3">{elements}</div>
		);
	}

	return <div className="group/assistant-turn">{elements}</div>;
}
