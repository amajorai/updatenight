"use client";

import { cn } from "@updatenight/ui/lib/utils";
import type React from "react";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { AgentImage } from "./agent-image";
import { AttachmentButton } from "./input/attachment-button";
import { FileAttachment } from "./input/file-attachment";
import { useInputTyping } from "./input/input-typing";
import { SendButton } from "./input/send-button";
import { type SuggestionItem, Suggestions } from "./input/suggestions";
import { InfoBarPanel, QuestionBarPanel } from "./input-bar-panels";
import type { InputBarProps, InputConfig } from "./input-bar-types";

export type {
	AttachedFile,
	AttachedImage,
	InputBarProps,
} from "./input-bar-types";

const DEFAULT_INPUT_CONFIG: InputConfig = {
	inputBarPlaceholder: "Send a message...",
	attachmentButtonPosition: "left",
	attachmentPreviewStyle: "thumbnail",
};

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: UI orchestration component with many conditional branches
export const InputBar = memo(function InputBar({
	onSend,
	status,
	onStop,
	placeholder,
	className,
	onAttach,
	attachedImages = [],
	attachedFiles = [],
	onRemoveImage,
	onRemoveFile,
	onPaste,
	isDragOver,
	enableImagePreview = true,
	value: controlledValue,
	onChange: controlledOnChange,
	disabled,
	autoFocus,
	suggestions = [],
	typingAnimation,
	infoBar,
	questionBar,
	leftActions,
	rightActions,
}: InputBarProps) {
	const [internalInput, setInternalInput] = useState("");
	const [isInfoBarOpen, setIsInfoBarOpen] = useState(true);
	const [dismissedQuestionId, setDismissedQuestionId] = useState<string | null>(
		null
	);
	const [questionBarIndex, setQuestionBarIndex] = useState(1);
	const isControlled = controlledValue !== undefined;
	const input = isControlled ? controlledValue : internalInput;
	const setInput = useCallback(
		(v: string) => {
			if (isControlled) {
				controlledOnChange?.(v);
			} else {
				setInternalInput(v);
			}
		},
		[isControlled, controlledOnChange]
	);
	const textareaRef = useRef<HTMLTextAreaElement>(null);
	const config = DEFAULT_INPUT_CONFIG;

	const isStreaming = status === "streaming" || status === "submitted";
	const isTyping = typingAnimation?.isActive ?? false;

	const noop = () => {
		/* no-op */
	};
	const { displayedText, showImage } = useInputTyping(
		typingAnimation?.text ?? "",
		typingAnimation?.duration ?? 2000,
		isTyping,
		typingAnimation?.onComplete ?? noop
	);

	const effectivePlaceholder = placeholder ?? config.inputBarPlaceholder;

	const showAttach = Boolean(onAttach);
	const attachRight = config.attachmentButtonPosition === "right";

	// biome-ignore lint/correctness/useExhaustiveDependencies: input change triggers textarea resize via DOM; dep list is intentional
	useEffect(() => {
		const el = textareaRef.current;
		if (!el) {
			return;
		}
		el.style.height = "0";
		const nextHeight = Math.min(el.scrollHeight, 120);
		el.style.height = `${nextHeight}px`;
		el.style.overflowY = el.scrollHeight > 120 ? "auto" : "hidden";
		el.style.overflowX = "hidden";
	}, [input]);

	useEffect(() => {
		if (!autoFocus) {
			return;
		}
		textareaRef.current?.focus();
	}, [autoFocus]);

	const handleSubmit = useCallback(() => {
		const trimmed = input.trim();
		if (!trimmed || isStreaming || disabled) {
			return;
		}
		onSend({ role: "user", content: trimmed });
		setInput("");
	}, [input, isStreaming, disabled, onSend, setInput]);

	const handleInfoBarClose = useCallback(() => {
		setIsInfoBarOpen(false);
		infoBar?.onClose?.();
	}, [infoBar]);

	const infoBarPosition = infoBar?.position ?? "top";
	const shouldShowInfoBar = Boolean(
		infoBar && (infoBar.title || infoBar.description)
	);

	const shouldShowQuestionBar = Boolean(
		questionBar && questionBar.id !== dismissedQuestionId
	);
	const questionBarData = questionBar;
	const questionSet = questionBarData?.questions ?? [];
	const hasQuestions = questionSet.length > 0;
	const derivedTotal = hasQuestions ? questionSet.length : 1;
	const totalQuestions = questionBarData?.totalQuestions ?? derivedTotal;
	const hasExternalQuestionNavigation = Boolean(
		questionBarData?.onPreviousQuestion || questionBarData?.onNextQuestion
	);
	const questionIndex = hasExternalQuestionNavigation
		? (questionBarData?.questionIndex ?? 1)
		: questionBarIndex;
	const clampedQuestionIndex = Math.max(
		1,
		Math.min(questionIndex, totalQuestions)
	);
	const activeQuestion = hasQuestions
		? questionSet[clampedQuestionIndex - 1]
		: undefined;
	const canGoPrev = clampedQuestionIndex > 1;
	const canGoNext = clampedQuestionIndex < totalQuestions;

	const handleQuestionPrevious = useCallback(() => {
		if (!canGoPrev) {
			return;
		}
		if (questionBarData?.onPreviousQuestion) {
			questionBarData.onPreviousQuestion();
			return;
		}
		setQuestionBarIndex((prev) => Math.max(1, prev - 1));
	}, [canGoPrev, questionBarData]);

	const handleQuestionNext = useCallback(() => {
		if (!canGoNext) {
			return;
		}
		if (questionBarData?.onNextQuestion) {
			questionBarData.onNextQuestion();
			return;
		}
		setQuestionBarIndex((prev) => Math.min(totalQuestions, prev + 1));
	}, [canGoNext, questionBarData, totalQuestions]);

	const handleKeyDown = useCallback(
		(e: React.KeyboardEvent) => {
			if (e.key === "Enter" && !e.shiftKey) {
				e.preventDefault();
				// Enter that confirms an IME candidate must not send a half-typed message.
				if (e.nativeEvent.isComposing || e.keyCode === 229) {
					return;
				}
				handleSubmit();
			}
		},
		[handleSubmit]
	);

	const hasInput = input.trim().length > 0;
	const hasContextItems = attachedImages.length > 0 || attachedFiles.length > 0;
	const showContextItems =
		hasContextItems && config.attachmentPreviewStyle !== "hidden";
	const imageDisplayMode =
		config.attachmentPreviewStyle === "thumbnail" ? "image-only" : "chip";

	const handleContainerClick = useCallback((e: React.MouseEvent) => {
		if (
			e.target === e.currentTarget ||
			!(e.target as HTMLElement).closest("button, textarea")
		) {
			textareaRef.current?.focus();
		}
	}, []);

	const handleSuggestionSelect = useCallback(
		(item: SuggestionItem) => {
			if (disabled || isStreaming) {
				return;
			}
			setInput(item.value ?? item.label);
			requestAnimationFrame(() => {
				const el = textareaRef.current;
				if (!el) {
					return;
				}
				el.focus();
				const end = el.value.length;
				el.setSelectionRange(end, end);
			});
		},
		[disabled, isStreaming, setInput]
	);

	const suggestionItems = Array.isArray(suggestions)
		? suggestions
		: (suggestions?.items ?? []);
	const suggestionsClassName = Array.isArray(suggestions)
		? undefined
		: suggestions?.className;
	const suggestionItemClassName = Array.isArray(suggestions)
		? undefined
		: suggestions?.itemClassName;

	return (
		<div className={cn("shrink-0 px-3 pb-3", className)}>
			<div className="mx-auto max-w-an">
				<div
					className={cn(
						"flex flex-col gap-0",
						shouldShowInfoBar
							? "rounded-an-input-border-radius bg-an-background-tertiary"
							: null
					)}
				>
					{shouldShowInfoBar && infoBarPosition === "top" && infoBar && (
						<InfoBarPanel
							data={infoBar}
							isOpen={isInfoBarOpen}
							onClose={handleInfoBarClose}
							position={infoBarPosition}
						/>
					)}
					{shouldShowQuestionBar && activeQuestion && questionBarData && (
						<QuestionBarPanel
							activeQuestion={activeQuestion}
							allowSkip={questionBarData.allowSkip}
							canGoNext={canGoNext}
							canGoPrev={canGoPrev}
							clampedIndex={clampedQuestionIndex}
							onDismiss={setDismissedQuestionId}
							onNext={handleQuestionNext}
							onPrev={handleQuestionPrevious}
							onSkip={questionBarData.onSkip}
							onSubmit={questionBarData.onSubmit}
							questionBarId={questionBarData.id}
							questionSet={questionSet}
							rounded={!shouldShowInfoBar || infoBarPosition === "bottom"}
							skipLabel={questionBarData.skipLabel}
							submitLabel={questionBarData.submitLabel}
							totalQuestions={totalQuestions}
						/>
					)}
					{/* biome-ignore lint/a11y/noStaticElementInteractions: container click delegates focus to inner textarea */}
					{/* biome-ignore lint/a11y/noNoninteractiveElementInteractions: container click delegates focus to inner textarea */}
					{/* biome-ignore lint/a11y/useKeyWithClickEvents: keyboard users interact with textarea directly */}
					<div
						className={cn(
							"relative cursor-text rounded-an-input-border-radius bg-an-input-background shadow-2xs ring-1 ring-foreground/10",
							isDragOver && "ring-2 ring-an-primary-color"
						)}
						onClick={handleContainerClick}
					>
						<div
							className={cn(
								"grid grid-rows-[0fr] transition-[grid-template-rows] duration-200 ease-out",
								showContextItems && "grid-rows-[1fr]"
							)}
						>
							<div className="overflow-hidden">
								{showContextItems && (
									<div className="flex flex-wrap items-center gap-[6px] px-an-context-padding pt-an-context-padding pb-0.5">
										{attachedImages.map((img) => (
											<FileAttachment
												display={imageDisplayMode}
												enableImagePreview={enableImagePreview}
												filename={img.filename}
												id={img.id}
												isImage
												key={img.id}
												onRemove={
													onRemoveImage
														? () => onRemoveImage(img.id)
														: undefined
												}
												size={img.size}
												url={img.url}
											/>
										))}
										{attachedFiles.map((file) => (
											<FileAttachment
												filename={file.filename}
												id={file.id}
												key={file.id}
												onRemove={
													onRemoveFile ? () => onRemoveFile(file.id) : undefined
												}
												size={file.size}
											/>
										))}
									</div>
								)}
							</div>
						</div>

						{isTyping && typingAnimation?.image && showImage && (
							<div className="flex flex-wrap gap-2 px-3 pt-3">
								<div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-md">
									<AgentImage
										alt=""
										className="h-full w-full object-cover"
										fill
										src={typingAnimation.image}
									/>
								</div>
							</div>
						)}

						<div className="min-h-[44px] pt-3 pr-3 pb-0 pl-3.5">
							{isTyping ? (
								<div className="w-full text-[14px] text-an-foreground-muted leading-[1.6]">
									<span>{displayedText}</span>
									<span className="ml-px inline-block h-[1em] w-[2px] animate-an-blink bg-an-foreground align-text-bottom" />
								</div>
							) : (
								<>
									<textarea
										className={cn(
											"peer w-full resize-none border-0 bg-transparent text-[14px] text-an-foreground leading-[1.6] outline-none placeholder:text-an-input-placeholder-color",
											"overflow-hidden",
											disabled && "cursor-not-allowed opacity-50"
										)}
										disabled={disabled}
										onChange={(e) => setInput(e.target.value)}
										onKeyDown={handleKeyDown}
										onPaste={onPaste}
										placeholder={effectivePlaceholder}
										ref={textareaRef}
										rows={1}
										value={input}
									/>
									<div className="pointer-events-none absolute inset-0 z-20 rounded-an-input-border-radius opacity-0 outline-2 outline-an-input-focus-outline transition-opacity duration-75 ease-in-out peer-focus:opacity-100 peer-focus-visible:opacity-100" />
								</>
							)}
						</div>

						<div className="flex items-center justify-between gap-3 px-2 pt-1 pb-2">
							<div className="flex min-w-0 items-center gap-1">
								{!attachRight && showAttach && onAttach && (
									<AttachmentButton onClick={onAttach} />
								)}
								{leftActions}
							</div>
							<div className="flex items-center gap-1">
								{rightActions}
								{attachRight && showAttach && onAttach && (
									<AttachmentButton onClick={onAttach} />
								)}
								<button
									className="cursor-pointer"
									onClick={() => {
										if (isStreaming) {
											onStop();
										} else if (hasInput) {
											handleSubmit();
										}
									}}
									type="button"
								>
									{(() => {
										let sendState: "streaming" | "typing" | "idle" = "idle";
										if (isStreaming) {
											sendState = "streaming";
										} else if (hasInput && !disabled) {
											sendState = "typing";
										}
										return <SendButton state={sendState} />;
									})()}
								</button>
							</div>
						</div>
					</div>
					{suggestionItems.length > 0 && (
						<Suggestions
							className={cn("mt-4 px-3", suggestionsClassName)}
							disabled={disabled || isStreaming}
							itemClassName={suggestionItemClassName}
							items={suggestionItems}
							onSelect={handleSuggestionSelect}
						/>
					)}
					{shouldShowInfoBar && infoBarPosition === "bottom" && infoBar && (
						<InfoBarPanel
							data={infoBar}
							isOpen={isInfoBarOpen}
							onClose={handleInfoBarClose}
							position={infoBarPosition}
						/>
					)}
				</div>
			</div>
		</div>
	);
});
