"use client";

import { cn } from "@updatenight/ui/lib/utils";
import { useState } from "react";
import { AgentImageProvider } from "./agent-image";
import { ErrorRetryProvider } from "./error-message";
import { type SuggestionItem, Suggestions } from "./input/suggestions";
import { InputBar } from "./input-bar";
import { MessageList } from "./message-list";
import type {
	QuestionAnswer,
	QuestionConfig,
} from "./question/question-prompt";
import type { AgentChatProps } from "./types";

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: UI orchestration component requires routing many props
export function AgentChat({
	messages,
	onSend,
	status,
	onStop,
	onRetry,
	error,
	classNames,
	slots,
	toolRenderers,
	attachments,
	showCopyToolbar,
	initialScrollBehavior,
	enableImagePreview,
	suggestions,
	emptyStatePosition = "default",
	emptySuggestionsPlacement = "input",
	emptySuggestionsPosition = "top",
	questionTool,
	className,
	imageComponent,
	style,
}: AgentChatProps) {
	const [draft, setDraft] = useState("");

	const ResolvedInputBar = slots?.InputBar ?? InputBar;
	const isEmpty = !error && messages.length === 0;
	const isCenteredEmptyState = isEmpty && emptyStatePosition === "center";

	const pendingQuestion = findPendingQuestion(messages, questionTool);
	const suggestionConfig = resolveSuggestions(suggestions);
	const showInputSuggestions =
		emptySuggestionsPlacement === "input" ||
		emptySuggestionsPlacement === "both";
	const showEmptySuggestions =
		isCenteredEmptyState &&
		(emptySuggestionsPlacement === "empty" ||
			emptySuggestionsPlacement === "both") &&
		suggestionConfig.items.length > 0;

	const handleEmptySuggestionSelect = (item: SuggestionItem) => {
		setDraft(item.value ?? item.label);
	};

	const emptySuggestionsNode = showEmptySuggestions ? (
		<Suggestions
			className={cn(
				"w-full justify-center",
				emptySuggestionsPosition === "top" ? "mb-3" : "mt-3",
				suggestionConfig.className
			)}
			disabled={status === "streaming" || status === "submitted"}
			itemClassName={cn("h-8 rounded-md px-3", suggestionConfig.itemClassName)}
			items={suggestionConfig.items}
			onSelect={handleEmptySuggestionSelect}
		/>
	) : null;

	const questionBarProp = pendingQuestion
		? buildQuestionBarProp(pendingQuestion, questionTool)
		: undefined;

	const inputBarNode = (
		<ResolvedInputBar
			attachedFiles={attachments?.files}
			attachedImages={attachments?.images}
			className={cn(classNames?.inputBar, isCenteredEmptyState && "px-0 pb-0")}
			isDragOver={attachments?.isDragOver}
			onAttach={attachments?.onAttach}
			onChange={setDraft}
			onPaste={attachments?.onPaste}
			onRemoveFile={attachments?.onRemoveFile}
			onRemoveImage={attachments?.onRemoveImage}
			onSend={onSend}
			onStop={onStop}
			placeholder="Send a message..."
			questionBar={questionBarProp}
			status={status}
			suggestions={showInputSuggestions ? suggestions : []}
			value={draft}
		/>
	);

	const chat = (
		<div
			className={cn(
				"flex h-full min-h-0 flex-col",
				classNames?.root,
				className
			)}
			style={style}
		>
			{isCenteredEmptyState ? (
				<div className="flex min-h-0 flex-1 items-center justify-center px-4 py-4">
					<div className="w-full max-w-an">
						{emptySuggestionsPosition === "top" ? emptySuggestionsNode : null}
						{inputBarNode}
						{emptySuggestionsPosition === "bottom"
							? emptySuggestionsNode
							: null}
					</div>
				</div>
			) : (
				<MessageList
					classNames={classNames}
					enableImagePreview={enableImagePreview}
					initialScrollBehavior={initialScrollBehavior}
					messages={
						error
							? [
									...messages,
									{
										id: "agent-chat-error",
										role: "assistant",
										parts: [
											{
												type: "error",
												title: "Request failed",
												message: error.message,
											},
										],
									} as unknown as (typeof messages)[number],
								]
							: messages
					}
					showCopyToolbar={showCopyToolbar}
					slots={slots}
					status={status}
					suppressQuestionTool={Boolean(pendingQuestion)}
					toolRenderers={toolRenderers}
				/>
			)}
			{isCenteredEmptyState ? null : inputBarNode}
		</div>
	);

	const withRetry = (
		<ErrorRetryProvider value={onRetry}>{chat}</ErrorRetryProvider>
	);
	return imageComponent ? (
		<AgentImageProvider value={imageComponent}>{withRetry}</AgentImageProvider>
	) : (
		withRetry
	);
}

type PendingQuestion = NonNullable<ReturnType<typeof findPendingQuestion>>;

function buildQuestionBarProp(
	pendingQuestion: PendingQuestion,
	questionTool: AgentChatProps["questionTool"]
) {
	return {
		id: pendingQuestion.id,
		questions: pendingQuestion.questions,
		questionIndex: pendingQuestion.questionIndex,
		totalQuestions: pendingQuestion.totalQuestions,
		onPreviousQuestion: pendingQuestion.onPreviousQuestion,
		onNextQuestion: pendingQuestion.onNextQuestion,
		submitLabel: pendingQuestion.submitLabel,
		skipLabel: pendingQuestion.skipLabel,
		allowSkip: pendingQuestion.allowSkip,
		onSubmit: (answer: QuestionAnswer) => {
			const idx = pendingQuestion.questionIndex
				? pendingQuestion.questionIndex - 1
				: 0;
			questionTool?.onAnswer?.({
				toolCallId: pendingQuestion.toolCallId,
				question: pendingQuestion.questions[idx] ?? pendingQuestion.question,
				answer,
			});
		},
	};
}

function resolveSuggestions(suggestions: AgentChatProps["suggestions"]) {
	if (Array.isArray(suggestions)) {
		return {
			items: suggestions,
			className: undefined,
			itemClassName: undefined,
		};
	}
	return {
		items: suggestions?.items ?? [],
		className: suggestions?.className,
		itemClassName: suggestions?.itemClassName,
	};
}

interface QuestionPart {
	input?: {
		questions?: QuestionConfig[];
		question?: QuestionConfig;
		questionIndex?: number;
		totalQuestions?: number;
		onPreviousQuestion?: () => void;
		onNextQuestion?: () => void;
		submitLabel?: string;
		skipLabel?: string;
		allowSkip?: boolean;
	};
	output?: { answer?: QuestionAnswer };
	toolCallId?: string;
	type?: string;
}

function buildQuestionResult(
	part: QuestionPart,
	i: number,
	p: number,
	questionTool: AgentChatProps["questionTool"]
) {
	const input = part.input;
	const questions = input?.questions ?? [];
	const firstQuestion = questions[0] ?? input?.question;
	if (!firstQuestion) {
		return;
	}
	if (part.output?.answer) {
		return null;
	}
	return {
		id: part.toolCallId ?? `question-${i}-${p}`,
		toolCallId: part.toolCallId,
		questions,
		question: firstQuestion,
		questionIndex: input?.questionIndex,
		totalQuestions:
			input?.totalQuestions ??
			(questions.length > 0 ? questions.length : undefined),
		onPreviousQuestion: input?.onPreviousQuestion,
		onNextQuestion: input?.onNextQuestion,
		submitLabel: questionTool?.submitLabel ?? input?.submitLabel,
		skipLabel: questionTool?.skipLabel ?? input?.skipLabel,
		allowSkip: questionTool?.allowSkip ?? input?.allowSkip,
	};
}

function findPendingQuestion(
	messages: AgentChatProps["messages"],
	questionTool: AgentChatProps["questionTool"]
) {
	for (let i = messages.length - 1; i >= 0; i -= 1) {
		const message = messages[i];
		if (message?.role !== "assistant") {
			continue;
		}
		const parts = message.parts ?? [];
		for (let p = parts.length - 1; p >= 0; p -= 1) {
			const part = parts[p] as QuestionPart;
			if (part?.type !== "tool-Question") {
				continue;
			}
			const result = buildQuestionResult(part, i, p, questionTool);
			if (result !== undefined) {
				return result;
			}
		}
	}
	return null;
}
