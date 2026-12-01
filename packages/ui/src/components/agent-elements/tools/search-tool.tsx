import { IconFileText } from "@tabler/icons-react";
import { cn } from "@updatenight/ui/lib/utils";
import { memo } from "react";
import { useToolComplete } from "../hooks/use-tool-complete";
import type { SourceType } from "../icons/source-icons";
import type { StepState, TimelineStep } from "../types/timeline";
import {
	deriveToolState,
	mapToolInvocationToStep,
	mapToolStateToStepState,
} from "../utils/tool-adapters";
import { ToolRowBase } from "./tool-row-base";

export interface SearchResult {
	date: string;
	source: SourceType;
	title: string;
}

export interface SearchGroupRichProps {
	defaultOpen?: boolean;
	onStepComplete: (id: string) => void;
	results?: SearchResult[];
	stepStates: Record<string, StepState>;
	toolSteps: Extract<TimelineStep, { type: "tool-call" }>[];
}

interface CompleteTrackerProps {
	onComplete: (id: string) => void;
	step: Extract<TimelineStep, { type: "tool-call" }>;
	stepStates: Record<string, StepState>;
}

function CompleteTracker({
	step,
	stepStates,
	onComplete,
}: CompleteTrackerProps) {
	useToolComplete(stepStates[step.id] === "animating", step.duration, () =>
		onComplete(step.id)
	);
	return null;
}

export function SearchGroupRich({
	toolSteps,
	stepStates,
	onStepComplete,
	results = [],
	defaultOpen,
}: SearchGroupRichProps) {
	const anyAnimating = toolSteps.some((s) => stepStates[s.id] === "animating");
	const searchQuery =
		toolSteps.find((s) => s.searchQuery)?.searchQuery ?? "searching...";
	const totalResults = results.length;
	const hasExpandableContent = totalResults > 0;

	return (
		<>
			{toolSteps.map((step) => (
				<CompleteTracker
					key={step.id}
					onComplete={onStepComplete}
					step={step}
					stepStates={stepStates}
				/>
			))}
			<ToolRowBase
				completeLabel={`Found ${totalResults} results`}
				defaultOpen={defaultOpen}
				expandable={hasExpandableContent}
				isAnimating={anyAnimating}
				shimmerLabel="Searching..."
			>
				<div className="overflow-hidden rounded-an-tool-border-radius border border-border bg-an-tool-background">
					<div className="flex h-7 items-center gap-1 border-an-tool-border-color border-b px-2.5 py-0 text-xs">
						<span className="font-medium text-foreground">Searched for</span>{" "}
						<span className="truncate text-muted-foreground">
							&ldquo;{searchQuery}&rdquo;
						</span>
					</div>
					<div className="max-h-[200px] overflow-y-auto bg-background">
						<div className="flex flex-col gap-1 p-1">
							{results.map((result) => (
								<div
									className={cn(
										"flex cursor-default items-center gap-2 rounded-[calc(var(--an-tool-border-radius)-4px)] px-2 py-1",
										"hover:bg-muted/50"
									)}
									key={`${result.source}-${result.title}`}
								>
									<div className="flex h-4 w-4 shrink-0 items-center justify-center text-muted-foreground">
										<IconFileText className="h-4 w-4" />
									</div>
									<span className="min-w-0 flex-1 truncate text-foreground/90 text-sm">
										{result.title}
									</span>
									<span className="shrink-0 whitespace-nowrap text-muted-foreground text-xs">
										{result.date || result.source}
									</span>
								</div>
							))}
						</div>
					</div>
				</div>
			</ToolRowBase>
		</>
	);
}

export interface SearchToolProps {
	defaultOpen?: boolean;
	part: {
		id?: string;
		toolCallId?: string;
		type?: string;
		state?: string;
		input?: Record<string, unknown>;
		args?: Record<string, unknown>;
		output?: Record<string, unknown>;
		result?: Record<string, unknown>;
	};
	results?: SearchResult[];
}

function normalizeResults(value: unknown): SearchResult[] | undefined {
	if (!Array.isArray(value)) {
		return;
	}
	const parsed = value
		.map((item) => {
			if (!item || typeof item !== "object") {
				return null;
			}
			const source = (item as { source?: unknown }).source;
			const title = (item as { title?: unknown }).title;
			const date = (item as { date?: unknown }).date;
			if (
				typeof source !== "string" ||
				typeof title !== "string" ||
				typeof date !== "string"
			) {
				return null;
			}
			return { source: source as SourceType, title, date };
		})
		.filter((item): item is SearchResult => Boolean(item));
	return parsed.length > 0 ? parsed : undefined;
}

export const SearchTool = memo(function SearchTool({
	part,
	results,
	defaultOpen,
}: SearchToolProps) {
	const toolState = deriveToolState(part.state);
	const step = mapToolInvocationToStep(part.toolCallId ?? part.id ?? "search", {
		toolName: part.type?.replace("tool-", "") || "WebSearch",
		args: part.input ?? part.args ?? {},
		state: toolState,
		result: part.output ?? part.result,
	});
	const stepState = mapToolStateToStepState(toolState);
	const stepStates = { [step.id]: stepState };
	const noop = () => {
		/* no-op */
	};

	return (
		<SearchGroupRich
			defaultOpen={defaultOpen}
			onStepComplete={noop}
			results={
				results ??
				normalizeResults(part.output?.results) ??
				normalizeResults(part.result?.results)
			}
			stepStates={stepStates}
			toolSteps={[step]}
		/>
	);
});
