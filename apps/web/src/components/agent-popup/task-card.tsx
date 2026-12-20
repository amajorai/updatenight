"use client";

import { Collapsible } from "@base-ui/react/collapsible";
import { useQuery } from "@tanstack/react-query";
import type { AgentTaskState } from "@updatenight/types/agent";
import { Markdown } from "@updatenight/ui/components/agent-elements/markdown";
import { Spinner } from "@updatenight/ui/components/spinner";
import { cn } from "@updatenight/ui/lib/utils";
import { Check, ChevronRight, X } from "lucide-react";
import { useEffect, useState } from "react";
import { fetchTask } from "./agent-api";
import { countLine, taskCardView } from "./agent-steps-data";

const POLL_MS = 2000;
/** Looks for a task that is not saved yet this many times, then gives up. */
const MISSING_TRIES = 5;

const STATE_LABELS: Record<AgentTaskState, string> = {
	done: "Done",
	failed: "Failed",
	running: "Running",
};

function StateIcon({ state }: { state: AgentTaskState }) {
	if (state === "running") {
		return <Spinner className="size-4" />;
	}
	const Icon = state === "done" ? Check : X;
	return (
		<Icon
			aria-hidden="true"
			className={cn("size-4", state === "failed" && "text-destructive")}
			strokeWidth={2.5}
		/>
	);
}

/**
 * A part of the answer the agent handed to a subagent: its title, state,
 * steps and result. The task runs on the server, so the card reads it from
 * there and keeps reading while it runs, also after a refresh.
 */
export function TaskCard({
	part,
}: {
	part: Record<string, unknown> & { type: string };
}) {
	const taskId = typeof part.toolCallId === "string" ? part.toolCallId : "";
	const called = part.state !== "input-streaming";
	const settled =
		part.state === "output-available" || part.state === "output-error";
	const query = useQuery({
		enabled: Boolean(taskId) && called,
		queryFn: () => fetchTask(taskId),
		queryKey: ["agent-task", taskId],
		refetchInterval: ({ state }) => {
			if (state.data?.state === "running") {
				return POLL_MS;
			}
			return state.data === null &&
				!settled &&
				state.dataUpdateCount < MISSING_TRIES
				? POLL_MS
				: false;
		},
		retry: 2,
	});
	const { data, dataUpdatedAt, refetch } = query;
	// The answer goes on when the task ends: read its last state then.
	useEffect(() => {
		if (settled && taskId) {
			refetch().catch(() => undefined);
		}
	}, [refetch, settled, taskId]);
	// How many times the server had no such task yet.
	const [misses, setMisses] = useState(0);
	useEffect(() => {
		if (data === null && dataUpdatedAt > 0) {
			setMisses((count) => count + 1);
		}
	}, [data, dataUpdatedAt]);

	const gaveUp = data === null && (settled || misses >= MISSING_TRIES);
	const task = taskCardView(part, data, gaveUp);
	const [open, setOpen] = useState(task.state === "running");
	const stepsLine =
		task.steps.length > 0
			? `${task.steps.length} ${task.steps.length === 1 ? "step" : "steps"}`
			: "";

	return (
		<Collapsible.Root
			className="un-agent-task flex flex-col rounded-[calc(var(--radius)+6px)] bg-muted"
			onOpenChange={setOpen}
			open={open}
		>
			<Collapsible.Trigger className="group flex min-h-12 w-full items-center gap-2.5 rounded-[calc(var(--radius)+6px)] px-3.5 py-2.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring">
				<span className="un-agent-chip flex size-7 shrink-0 items-center justify-center rounded-full">
					<StateIcon state={task.state} />
				</span>
				<span className="min-w-0 flex-1">
					<span className="block truncate font-medium text-[14px]">
						{task.title}
					</span>
					<span className="block text-[12px] text-muted-foreground">
						{["Task", STATE_LABELS[task.state], stepsLine]
							.filter(Boolean)
							.join(" · ")}
					</span>
				</span>
				<ChevronRight
					aria-hidden="true"
					className="size-4 shrink-0 text-muted-foreground transition-transform duration-150 group-data-panel-open:rotate-90"
				/>
			</Collapsible.Trigger>
			<Collapsible.Panel className="flex flex-col gap-3 px-3.5 pb-3.5">
				{task.steps.length > 0 ? (
					<ol className="flex flex-col gap-1.5 border-border border-l pl-3">
						{task.steps.map((step, index) => (
							<li
								className="flex min-w-0 items-baseline gap-2 text-[13px]"
								// Steps only ever get added at the end.
								// biome-ignore lint/suspicious/noArrayIndexKey: steps have no id
								key={index}
							>
								<span
									className={cn(
										"min-w-0 truncate",
										step.failed ? "text-destructive" : "text-foreground"
									)}
								>
									{step.label}
								</span>
								<span className="shrink-0 text-muted-foreground">
									{step.failed ? "Failed" : countLine(step.count ?? null)}
								</span>
							</li>
						))}
					</ol>
				) : null}
				{task.state === "running" && task.steps.length === 0 ? (
					<p className="text-[13px] text-muted-foreground">Starting...</p>
				) : null}
				{task.state === "done" && task.result ? (
					<div className="text-[14px]">
						<Markdown content={task.result} />
					</div>
				) : null}
				{task.state === "failed" ? (
					<p className="text-[13px] text-muted-foreground">
						{task.error ?? "The task could not finish."}
					</p>
				) : null}
			</Collapsible.Panel>
		</Collapsible.Root>
	);
}
