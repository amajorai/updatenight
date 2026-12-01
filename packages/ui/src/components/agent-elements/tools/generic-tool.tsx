import type React from "react";
import { memo } from "react";
import { useToolComplete } from "../hooks/use-tool-complete";
import type { StepState, TimelineStep } from "../types/timeline";
import { ToolRowBase } from "./tool-row-base";

export interface GenericToolRowProps {
	onComplete: () => void;
	state: StepState;
	step: Extract<TimelineStep, { type: "tool-call" }>;
}

export function GenericToolRow({
	step,
	state,
	onComplete,
}: GenericToolRowProps) {
	useToolComplete(state === "animating", step.duration, onComplete);
	const isPending = state === "animating";

	return (
		<ToolRowBase
			completeLabel={step.toolName}
			detail={step.toolDetail}
			isAnimating={isPending}
			shimmerLabel={step.toolName}
		/>
	);
}

export interface GenericToolProps {
	icon?: React.ComponentType<{ className?: string }>;
	isError?: boolean;
	isPending: boolean;
	subtitle?: string;
	title: string;
}

export const GenericTool = memo(function GenericTool({
	icon,
	title,
	subtitle,
	isPending,
	isError,
}: GenericToolProps) {
	const Icon = icon;
	const displayLabel = isError ? `${title} failed` : title;

	return (
		<ToolRowBase
			completeLabel={displayLabel}
			detail={subtitle}
			icon={
				Icon ? (
					<Icon className="h-full w-full shrink-0 text-muted-foreground" />
				) : undefined
			}
			isAnimating={isPending}
			shimmerLabel={title}
		/>
	);
});
