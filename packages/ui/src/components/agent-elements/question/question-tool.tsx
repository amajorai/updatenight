"use client";

import {
	ChevronDownIcon,
	ChevronUpIcon,
	MessageCircleQuestionMarkIcon,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { QuestionAnswer, QuestionConfig } from "./question-prompt";
import { QuestionPrompt } from "./question-prompt";

export interface QuestionToolPart {
	input?: {
		questions: QuestionConfig[];
		questionIndex?: number;
		totalQuestions?: number;
		onPreviousQuestion?: () => void;
		onNextQuestion?: () => void;
		submitLabel?: string;
		nextLabel?: string;
		skipLabel?: string;
		allowSkip?: boolean;
		onSubmitAnswer?: (answer: QuestionAnswer) => void;
	};
	output?: {
		answer?: QuestionAnswer;
	};
	state?: string;
	toolCallId?: string;
	type: string;
}

export interface QuestionToolProps {
	chatStatus?: string;
	part: QuestionToolPart;
}

function formatAnswer(answer: QuestionAnswer) {
	if (answer.kind === "skip") {
		return "Skipped";
	}
	if (answer.kind === "text") {
		return answer.text || "Answered";
	}
	const ids = answer.selectedIds?.length ? answer.selectedIds.join(", ") : "";
	if (answer.text) {
		return ids ? `${ids} (${answer.text})` : answer.text;
	}
	return ids || "Answered";
}

export function QuestionTool({ part }: QuestionToolProps) {
	const [localIndex, setLocalIndex] = useState(part.input?.questionIndex ?? 1);
	const questions: QuestionConfig[] = part.input?.questions ?? [];
	const totalQuestions = part.input?.totalQuestions ?? questions.length;
	const isControlled = typeof part.input?.questionIndex === "number";
	let questionIndex: number;
	if (isControlled) {
		questionIndex = part.input?.questionIndex ?? 1;
	} else if (questions.length > 0) {
		questionIndex = localIndex;
	} else {
		questionIndex = part.input?.questionIndex ?? 1;
	}
	const clampedIndex = Math.max(1, Math.min(questionIndex, totalQuestions));
	const question = questions[clampedIndex - 1];
	const [localAnswers, setLocalAnswers] = useState<
		Record<number, QuestionAnswer>
	>({});

	useEffect(() => {
		if (typeof part.input?.questionIndex === "number") {
			setLocalIndex(part.input.questionIndex);
		}
	}, [part.input?.questionIndex]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: reset answers on new tool call; intentionally not tracking questionIndex here
	useEffect(() => {
		setLocalAnswers({});
		setLocalIndex(part.input?.questionIndex ?? 1);
	}, [part.toolCallId]);

	const outputAnswer = part.output?.answer;
	const answeredCount = Object.keys(localAnswers).length;
	const isComplete =
		totalQuestions === 1
			? !!outputAnswer || answeredCount >= 1
			: totalQuestions > 0 && answeredCount >= totalQuestions;
	const showNavigation = totalQuestions > 1 && !isComplete;
	const canGoPrev = clampedIndex > 1;
	const canGoNext = clampedIndex < totalQuestions;
	const summaryAnswers = useMemo(() => {
		if (!isComplete || totalQuestions <= 1) {
			return [];
		}
		return Array.from({ length: totalQuestions }, (_, idx) => ({
			index: idx + 1,
			answer: localAnswers[idx + 1],
		}));
	}, [isComplete, localAnswers, totalQuestions]);
	const summaryText = useMemo(() => {
		if (!isComplete) {
			return "";
		}
		if (summaryAnswers.length > 0) {
			return summaryAnswers
				.map(
					(item) =>
						`${item.index}: ${item.answer ? formatAnswer(item.answer) : "Pending"}`
				)
				.join(" • ");
		}
		if (outputAnswer) {
			return formatAnswer(outputAnswer);
		}
		if (localAnswers[clampedIndex]) {
			return formatAnswer(localAnswers[clampedIndex]);
		}
		return "Pending";
	}, [isComplete, summaryAnswers, outputAnswer, localAnswers, clampedIndex]);

	if (!question) {
		return null;
	}

	const goPrev = () => {
		if (!canGoPrev) {
			return;
		}
		part.input?.onPreviousQuestion?.();
		if (!isControlled) {
			setLocalIndex((prev) => Math.max(1, prev - 1));
		}
	};

	const goNext = () => {
		if (!canGoNext) {
			return;
		}
		part.input?.onNextQuestion?.();
		if (!isControlled) {
			setLocalIndex((prev) => Math.min(totalQuestions, prev + 1));
		}
	};

	return (
		<div className="overflow-hidden rounded-an-tool-border-radius border border-border bg-an-tool-background">
			<div className="flex h-7 items-center justify-between border-border border-b px-3 text-an-tool-color-muted text-xs">
				<div className="inline-flex items-center gap-1.5">
					<MessageCircleQuestionMarkIcon className="h-3.5 w-3.5" />
					Question
				</div>
				{showNavigation && (
					<div className="inline-flex items-center gap-1">
						<button
							aria-label="Previous question"
							className="inline-flex size-5 items-center justify-center rounded-[4px] hover:bg-an-background-secondary disabled:opacity-40"
							disabled={!canGoPrev}
							onClick={goPrev}
							type="button"
						>
							<ChevronUpIcon className="h-3.5 w-3.5" />
						</button>
						<span>
							{clampedIndex} of {totalQuestions}
						</span>
						<button
							aria-label="Next question"
							className="inline-flex size-5 items-center justify-center rounded-[4px] hover:bg-an-background-secondary disabled:opacity-40"
							disabled={!canGoNext}
							onClick={goNext}
							type="button"
						>
							<ChevronDownIcon className="h-3.5 w-3.5" />
						</button>
					</div>
				)}
			</div>

			{isComplete ? (
				<div className="bg-background px-3 py-2 text-an-tool-color-muted text-xs">
					{summaryText}
				</div>
			) : (
				<QuestionPrompt
					allowSkip={part.input?.allowSkip}
					initialAnswer={localAnswers[clampedIndex]}
					key={`${clampedIndex}-${question.title}`}
					nextLabel={part.input?.nextLabel}
					onSubmit={(nextAnswer) => {
						setLocalAnswers((prev) => ({
							...prev,
							[clampedIndex]: nextAnswer,
						}));
						part.input?.onSubmitAnswer?.(nextAnswer);
						if (clampedIndex < totalQuestions) {
							goNext();
						}
					}}
					questionIndex={clampedIndex}
					questions={questions}
					skipLabel={part.input?.skipLabel}
					submitLabel={part.input?.submitLabel}
					totalQuestions={totalQuestions}
				/>
			)}
		</div>
	);
}
