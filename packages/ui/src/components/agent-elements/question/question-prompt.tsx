"use client";

import { cn } from "@updatenight/ui/lib/utils";
import { useEffect, useMemo, useState } from "react";

export interface QuestionOption {
	description?: string;
	id: string;
	label: string;
}

export interface QuestionConfig {
	allowCustom?: boolean;
	customLabel?: string;
	customPlaceholder?: string;
	description?: string;
	kind: "single" | "multi" | "text";
	maxSelections?: number;
	minSelections?: number;
	options?: QuestionOption[];
	placeholder?: string;
	title: string;
}

export interface QuestionAnswer {
	kind: "single" | "multi" | "text" | "skip";
	selectedIds?: string[];
	text?: string;
}

const QUESTION_CUSTOM_ID = "__custom__";

function optionBadge(idx: number) {
	return String.fromCharCode(65 + idx);
}

export interface QuestionPromptProps {
	allowSkip?: boolean;
	className?: string;
	initialAnswer?: QuestionAnswer;
	/**
	 * Label of the primary action while more questions follow (default "Next").
	 * The host (for example QuestionTool) advances after onSubmit fires.
	 */
	nextLabel?: string;
	onNextQuestion?: () => void;
	onPreviousQuestion?: () => void;
	onSkip?: () => void;
	onSubmit: (answer: QuestionAnswer) => void;
	questionIndex?: number;
	questions: QuestionConfig[];
	skipLabel?: string;
	/** Label of the primary action on the last question (default "Send"). */
	submitLabel?: string;
	totalQuestions?: number;
}

export function QuestionPrompt({
	questions,
	questionIndex = 1,
	totalQuestions,
	onPreviousQuestion,
	onNextQuestion,
	submitLabel = "Send",
	nextLabel = "Next",
	skipLabel = "Skip",
	allowSkip = true,
	initialAnswer,
	onSubmit,
	onSkip,
	className,
}: QuestionPromptProps) {
	const [selectedIds, setSelectedIds] = useState<string[]>([]);
	const [customText, setCustomText] = useState("");
	const [textValue, setTextValue] = useState("");
	const resolvedTotal = totalQuestions ?? questions.length;
	const clampedIndex = Math.max(1, Math.min(questionIndex, resolvedTotal));
	const activeQuestion = questions[clampedIndex - 1];
	const customEnabled = activeQuestion?.allowCustom ?? false;
	const showNav =
		resolvedTotal > 1 && (!!onPreviousQuestion || !!onNextQuestion);
	const canGoPrev = clampedIndex > 1;
	const canGoNext = clampedIndex < resolvedTotal;
	const isLastQuestion = clampedIndex >= resolvedTotal;
	const primaryLabel = isLastQuestion ? submitLabel : nextLabel;

	// biome-ignore lint/correctness/useExhaustiveDependencies: selectedIds is tracked via stable join string to avoid re-runs on array reference changes
	useEffect(() => {
		if (!initialAnswer || initialAnswer.kind === "skip") {
			setSelectedIds([]);
			setCustomText("");
			setTextValue("");
			return;
		}

		if (activeQuestion?.kind === "text") {
			setSelectedIds([]);
			setCustomText("");
			setTextValue(initialAnswer.text ?? "");
			return;
		}

		const nextSelected = new Set(initialAnswer.selectedIds ?? []);
		const nextCustomText = initialAnswer.text ?? "";
		if (customEnabled && nextCustomText.trim().length > 0) {
			nextSelected.add(QUESTION_CUSTOM_ID);
		}
		setSelectedIds(Array.from(nextSelected));
		setCustomText(nextCustomText);
		setTextValue("");
	}, [
		activeQuestion?.kind,
		clampedIndex,
		customEnabled,
		initialAnswer?.kind,
		initialAnswer?.text,
		initialAnswer?.selectedIds?.join("|"),
	]);

	const canSubmit = useMemo(() => {
		if (activeQuestion?.kind === "text") {
			return textValue.trim().length > 0;
		}

		const selectedNonCustom = selectedIds.filter(
			(id) => id !== QUESTION_CUSTOM_ID
		).length;
		const hasCustomText = customText.trim().length > 0;
		const total = selectedNonCustom + (hasCustomText ? 1 : 0);

		if (activeQuestion?.kind === "single") {
			return total === 1;
		}

		const min = activeQuestion?.minSelections ?? 1;
		const max = activeQuestion?.maxSelections;
		if (total < min) {
			return false;
		}
		if (typeof max === "number" && total > max) {
			return false;
		}
		return total > 0;
	}, [
		activeQuestion?.kind,
		activeQuestion?.minSelections,
		activeQuestion?.maxSelections,
		selectedIds,
		customText,
		textValue,
	]);

	const toggleMulti = (id: string) => {
		setSelectedIds((prev) =>
			prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
		);
	};

	const handleSingleSelect = (id: string) => {
		setSelectedIds([id]);
	};

	const handleCustomTextChange = (nextValue: string) => {
		setCustomText(nextValue);
		if (!activeQuestion) {
			return;
		}
		if (activeQuestion.kind === "single") {
			setSelectedIds(nextValue.trim().length > 0 ? [QUESTION_CUSTOM_ID] : []);
			return;
		}
		setSelectedIds((prev) => {
			const hasCustom = prev.includes(QUESTION_CUSTOM_ID);
			if (nextValue.trim().length > 0 && !hasCustom) {
				return [...prev, QUESTION_CUSTOM_ID];
			}
			if (nextValue.trim().length === 0 && hasCustom) {
				return prev.filter((id) => id !== QUESTION_CUSTOM_ID);
			}
			return prev;
		});
	};

	const handleSubmit = () => {
		if (!(canSubmit && activeQuestion)) {
			return;
		}
		if (activeQuestion.kind === "text") {
			onSubmit({ kind: "text", text: textValue.trim() });
			return;
		}

		const selectedNonCustom = selectedIds.filter(
			(id) => id !== QUESTION_CUSTOM_ID
		);
		const answerText = customText.trim() || undefined;
		onSubmit({
			kind: activeQuestion.kind,
			selectedIds: selectedNonCustom,
			text: answerText || undefined,
		});
	};

	const handleSkip = () => {
		onSkip?.();
		onSubmit({ kind: "skip" });
	};

	if (!activeQuestion) {
		return null;
	}

	return (
		<div className={cn("space-y-2 bg-background px-3 py-2", className)}>
			<div
				className="flex items-center justify-between gap-px"
				data-total-questions={resolvedTotal}
			>
				<div className="flex items-center gap-2 text-an-tool-color text-sm">
					<span className="inline-flex h-5 min-w-5 items-center justify-center rounded-[4px] px-1 font-medium text-an-tool-color-muted text-sm">
						{clampedIndex}
					</span>
					<span>{activeQuestion.title}</span>
				</div>
			</div>

			{activeQuestion.kind !== "text" &&
				(activeQuestion.options?.length ?? 0) > 0 && (
					<div className="space-y-px">
						{activeQuestion.options?.map((option, idx) => {
							const checked = selectedIds.includes(option.id);
							return (
								<button
									className="-mx-2 flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-an-background-secondary"
									key={option.id}
									onClick={() => {
										if (activeQuestion.kind === "single") {
											handleSingleSelect(option.id);
											if (customEnabled) {
												setCustomText("");
											}
										} else {
											toggleMulti(option.id);
										}
									}}
									type="button"
								>
									<span
										className={cn(
											"inline-flex h-5 min-w-5 items-center justify-center rounded-[4px] border px-1 font-medium text-sm",
											checked
												? "border-an-primary-color bg-an-primary-color text-an-send-button-color"
												: "border-border bg-transparent text-an-tool-color-muted"
										)}
									>
										{optionBadge(idx)}
									</span>
									<span className="text-an-tool-color text-sm">
										{option.label}
										{option.description && (
											<span className="text-an-tool-color-muted">
												{" "}
												{option.description}
											</span>
										)}
									</span>
								</button>
							);
						})}

						{customEnabled && (
							<div className="flex items-center gap-2 pt-1">
								<span
									className={cn(
										"inline-flex h-5 min-w-5 items-center justify-center rounded-[4px] border px-1 font-medium text-sm",
										selectedIds.includes(QUESTION_CUSTOM_ID)
											? "border-an-primary-color bg-an-primary-color text-an-send-button-color"
											: "border-border bg-transparent text-an-tool-color-muted"
									)}
								>
									{optionBadge(activeQuestion.options?.length ?? 0)}
								</span>
								<input
									className="h-7 w-full rounded-md border border-border bg-background px-2 text-an-tool-color text-sm"
									onChange={(event) =>
										handleCustomTextChange(event.target.value)
									}
									placeholder={
										activeQuestion.customPlaceholder ?? "Type your answer"
									}
									value={customText}
								/>
							</div>
						)}
					</div>
				)}

			{activeQuestion.kind === "text" && (
				<textarea
					className="w-full resize-y rounded-md border border-border bg-background px-2 py-1.5 text-an-tool-color text-sm"
					onChange={(event) => setTextValue(event.target.value)}
					placeholder={activeQuestion.placeholder ?? "Type your answer"}
					rows={3}
					value={textValue}
				/>
			)}

			<div
				className={cn(
					"flex items-center gap-1.5",
					showNav ? "justify-between" : "justify-end"
				)}
			>
				{showNav && (
					<div className="flex items-center gap-1.5">
						{onPreviousQuestion && (
							<button
								className="h-6 rounded-[4px] px-2 text-muted-foreground text-sm hover:text-an-tool-color disabled:opacity-60"
								disabled={!canGoPrev}
								onClick={onPreviousQuestion}
								type="button"
							>
								Previous
							</button>
						)}
						{onNextQuestion && (
							<button
								className="h-6 rounded-[4px] px-2 text-muted-foreground text-sm hover:text-an-tool-color disabled:opacity-60"
								disabled={!canGoNext}
								onClick={onNextQuestion}
								type="button"
							>
								Next
							</button>
						)}
					</div>
				)}
				<div className="flex items-center justify-end gap-1.5">
					{allowSkip && (
						<button
							className="h-6 rounded-[4px] px-2 text-muted-foreground text-sm transition-[background-color,color,transform] duration-150 hover:bg-muted/50 hover:text-an-tool-color active:scale-[0.98]"
							onClick={handleSkip}
							type="button"
						>
							{skipLabel}
						</button>
					)}
					<button
						className="h-6 rounded-[4px] bg-an-primary-color px-2.5 font-medium text-an-send-button-color text-sm transition-[background-color,transform] duration-150 hover:bg-an-primary-color/90 active:scale-[0.98] disabled:opacity-60 disabled:active:scale-100 disabled:hover:bg-an-primary-color"
						disabled={!canSubmit}
						onClick={handleSubmit}
						type="button"
					>
						{primaryLabel}
					</button>
				</div>
			</div>
		</div>
	);
}
