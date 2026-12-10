"use client";

import { cn } from "@updatenight/ui/lib/utils";
import {
	ChevronDownIcon,
	ChevronUpIcon,
	MessageCircleQuestionMarkIcon,
	XIcon,
} from "lucide-react";
import type {
	QuestionAnswer,
	QuestionConfig,
} from "./question/question-prompt";
import { QuestionPrompt } from "./question/question-prompt";

export interface InfoBarData {
	action?: { label: string; onClick: () => void };
	description?: string;
	onClose?: () => void;
	position?: "top" | "bottom";
	title?: string;
}

export function InfoBarPanel({
	data,
	isOpen,
	position,
	onClose,
}: {
	data: InfoBarData;
	isOpen: boolean;
	position: "top" | "bottom";
	onClose: () => void;
}) {
	return (
		<div
			className={cn(
				"flex h-[34px] items-center justify-between gap-3 px-3",
				"overflow-hidden transition-all duration-150 ease-out",
				isOpen ? "max-h-[34px] opacity-100" : "max-h-0 opacity-0",
				position === "top"
					? "rounded-t-an-input-border-radius"
					: "rounded-b-an-input-border-radius"
			)}
		>
			<div className="min-w-0 truncate text-an-foreground text-xs">
				{data.title && <span className="font-medium">{data.title}</span>}
				{data.description && (
					<span className="text-an-foreground-muted/80">
						{data.title ? ` ${data.description}` : data.description}
					</span>
				)}
			</div>
			<div className="flex shrink-0 items-center gap-1">
				{data.action && (
					<button
						className="h-6 rounded-[4px] bg-an-primary-color px-2 font-medium text-an-send-button-color text-xs transition-[background-color,transform] duration-150 hover:bg-an-primary-color/90 active:scale-[0.98]"
						onClick={data.action.onClick}
						type="button"
					>
						{data.action.label}
					</button>
				)}
				{data.onClose && (
					<button
						aria-label="Close"
						className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-an-foreground-muted/70 hover:bg-an-background-secondary hover:text-an-foreground"
						onClick={onClose}
						type="button"
					>
						<XIcon className="h-3.5 w-3.5" strokeWidth={2} />
					</button>
				)}
			</div>
		</div>
	);
}

interface QuestionBarPanelProps {
	activeQuestion: QuestionConfig;
	allowSkip?: boolean;
	canGoNext: boolean;
	canGoPrev: boolean;
	clampedIndex: number;
	onDismiss: (id: string) => void;
	onNext: () => void;
	onPrev: () => void;
	onSkip?: () => void;
	onSubmit: (answer: QuestionAnswer) => void;
	questionBarId: string;
	questionSet: QuestionConfig[];
	rounded: boolean;
	skipLabel?: string;
	submitLabel?: string;
	totalQuestions: number;
}

export function QuestionBarPanel({
	activeQuestion,
	canGoNext,
	canGoPrev,
	clampedIndex,
	onDismiss,
	onNext,
	onPrev,
	questionBarId,
	questionSet,
	rounded,
	allowSkip,
	onSkip,
	onSubmit,
	skipLabel,
	submitLabel,
	totalQuestions,
}: QuestionBarPanelProps) {
	const showNav = totalQuestions > 1;
	return (
		<div
			className={cn(
				"mx-auto w-full max-w-[calc(100%-24px)] border-border border-x border-t",
				rounded ? "rounded-t-an-input-border-radius" : null
			)}
		>
			<div className="flex h-7 items-center justify-between border-border border-b px-3 text-an-tool-color-muted text-xs">
				<div className="inline-flex items-center gap-1.5">
					<MessageCircleQuestionMarkIcon className="h-3.5 w-3.5" />
					Question
				</div>
				{showNav && (
					<div className="inline-flex items-center gap-1">
						<button
							aria-label="Previous question"
							className="inline-flex size-5 items-center justify-center rounded-[4px] hover:bg-an-background-secondary disabled:opacity-40"
							disabled={!canGoPrev}
							onClick={onPrev}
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
							onClick={onNext}
							type="button"
						>
							<ChevronDownIcon className="h-3.5 w-3.5" />
						</button>
					</div>
				)}
			</div>
			<QuestionPrompt
				allowSkip={allowSkip}
				key={`${clampedIndex}-${activeQuestion.title ?? "question"}`}
				onSkip={() => onSkip?.()}
				onSubmit={(answer) => {
					onSubmit(answer);
					onDismiss(questionBarId);
				}}
				questionIndex={clampedIndex}
				questions={questionSet}
				skipLabel={skipLabel}
				submitLabel={submitLabel}
				totalQuestions={totalQuestions}
			/>
		</div>
	);
}
