import { memo } from "react";
import { useToolComplete } from "../hooks/use-tool-complete";
import type { StepState, TimelineStep } from "../types/timeline";
import {
	deriveToolState,
	mapToolInvocationToStep,
	mapToolStateToStepState,
} from "../utils/tool-adapters";
import { ToolRowBase } from "./tool-row-base";

export interface ThinkingCollapsedProps {
	defaultOpen?: boolean;
	expanded?: boolean;
	onComplete: () => void;
	onToggleExpand?: () => void;
	state: StepState;
	step: Extract<TimelineStep, { type: "tool-call" }>;
}

export function ThinkingCollapsed({
	step,
	state,
	onComplete,
	defaultOpen,
	expanded,
	onToggleExpand,
}: ThinkingCollapsedProps) {
	useToolComplete(state === "animating", step.duration, onComplete);

	return (
		<ToolRowBase
			completeLabel="Thought"
			defaultOpen={defaultOpen}
			expandable={!!step.thoughtContent}
			expanded={expanded}
			isAnimating={state === "animating"}
			onToggleExpand={onToggleExpand}
			shimmerLabel="Thinking"
		>
			<div className="max-h-[175px] overflow-y-auto">
				<p className="whitespace-pre-wrap text-muted-foreground text-sm">
					{step.thoughtContent}
				</p>
			</div>
		</ToolRowBase>
	);
}

export interface ThinkingToolProps {
	defaultOpen?: boolean;
	expanded?: boolean;
	onComplete?: () => void;
	onToggleExpand?: () => void;
	part?: Record<string, unknown>;
	state?: StepState;
	step?: Extract<TimelineStep, { type: "tool-call" }>;
}

export const ThinkingTool = memo(function ThinkingTool({
	part,
	step: externalStep,
	state: externalState,
	onComplete: externalOnComplete,
	defaultOpen,
	expanded,
	onToggleExpand,
}: ThinkingToolProps) {
	let step: Extract<TimelineStep, { type: "tool-call" }>;
	let stepState: StepState;
	let onComplete: () => void;

	if (externalStep && externalState && externalOnComplete) {
		step = externalStep;
		stepState = externalState;
		onComplete = externalOnComplete;
	} else if (part) {
		const toolState = deriveToolState(part.state);
		step = mapToolInvocationToStep(
			(part.toolCallId as string) ?? (part.id as string) ?? "thinking",
			{
				toolName: "Thinking",
				args:
					(part.input as Record<string, unknown>) ??
					(part.args as Record<string, unknown>) ??
					{},
				state: toolState,
				result: part.output ?? part.result,
			}
		);
		stepState = mapToolStateToStepState(toolState);
		onComplete = () => {
			/* no-op */
		};
	} else {
		return null;
	}

	return (
		<ThinkingCollapsed
			defaultOpen={defaultOpen}
			expanded={expanded}
			onComplete={onComplete}
			onToggleExpand={onToggleExpand}
			state={stepState}
			step={step}
		/>
	);
});
