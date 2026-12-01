import { cn } from "@updatenight/ui/lib/utils";
import { memo, useMemo } from "react";
import { CheckIcon, IconArrowRight } from "../icons";
import { TextShimmer } from "../text-shimmer";
import { areToolPropsEqual, getToolStatus } from "../utils/format-tool";

export interface TodoItem {
	activeForm?: string;
	content: string;
	status: "pending" | "in_progress" | "completed";
}

export interface TodoToolProps {
	chatStatus?: string;
	part: Record<string, unknown>;
}

export interface TodoChange {
	index: number;
	newStatus: TodoItem["status"];
	oldStatus?: TodoItem["status"];
	todo: TodoItem;
}

type ChangeType = "creation" | "single" | "multiple";

export interface DetectedChanges {
	items: TodoChange[];
	type: ChangeType;
}

function detectChanges(
	oldTodos: TodoItem[],
	newTodos: TodoItem[]
): DetectedChanges {
	if (!oldTodos || oldTodos.length === 0) {
		return {
			type: "creation",
			items: newTodos.map((todo, index) => ({
				todo,
				newStatus: todo.status,
				index,
			})),
		};
	}

	const changes: TodoChange[] = [];
	for (const [index, newTodo] of newTodos.entries()) {
		const oldTodo = oldTodos[index];
		if (!oldTodo || oldTodo.status !== newTodo.status) {
			changes.push({
				todo: newTodo,
				oldStatus: oldTodo?.status,
				newStatus: newTodo.status,
				index,
			});
		}
	}

	if (changes.length === 1) {
		return { type: "single", items: changes };
	}
	return { type: "multiple", items: changes };
}

const TodoStatusIcon = ({
	status,
	isPending,
}: {
	status: TodoItem["status"];
	isPending?: boolean;
}) => {
	if (isPending && status === "in_progress") {
		return (
			<div className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border border-an-foreground-muted/60">
				<IconArrowRight className="h-2 w-2 text-an-foreground-muted/70" />
			</div>
		);
	}

	switch (status) {
		case "completed":
			return (
				<div className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border border-an-foreground-muted/40">
					<CheckIcon className="h-2 w-2 text-an-foreground-muted/70" />
				</div>
			);
		case "in_progress":
			return (
				<div className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border border-an-foreground-muted/60">
					<IconArrowRight className="h-2 w-2 text-an-foreground-muted/70" />
				</div>
			);
		default:
			return (
				<div className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border border-an-foreground-muted/60" />
			);
	}
};

const TodoListItem = memo(function TodoListItem({
	todo,
	isPending,
}: {
	todo: TodoItem;
	isPending: boolean;
}) {
	return (
		<div className={cn("flex items-start gap-2")}>
			<div className="mt-[2px]">
				<TodoStatusIcon isPending={isPending} status={todo.status} />
			</div>
			<span
				className={cn(
					"text-sm",
					todo.status === "completed" && "line-through",
					isPending || todo.status === "completed" || todo.status === "pending"
						? "text-an-foreground/60"
						: "text-an-foreground/80"
				)}
			>
				{todo.content}
			</span>
		</div>
	);
});

export const TodoTool = memo(function TodoTool({
	part,
	chatStatus,
}: TodoToolProps) {
	const { isPending } = getToolStatus(part, chatStatus);

	const isStreaming = part.state === "input-streaming";
	const output = part.output as Record<string, unknown> | undefined;
	const input = part.input as Record<string, unknown> | undefined;
	const oldTodos: TodoItem[] = (output?.oldTodos as TodoItem[]) || [];
	const newTodos: TodoItem[] =
		(input?.todos as TodoItem[]) || (output?.newTodos as TodoItem[]) || [];

	const isCreation = oldTodos.length === 0;
	const changes = useMemo(
		() => detectChanges(oldTodos, newTodos),
		[oldTodos, newTodos]
	);

	if (isStreaming || newTodos.length === 0) {
		return (
			<div className="space-y-2 text-an-foreground/80 text-sm leading-relaxed">
				<div className="text-an-foreground/60">
					<TextShimmer
						as="span"
						className="m-0 inline-flex h-4 items-center text-sm leading-none"
						duration={1.2}
					>
						{isCreation ? "Creating to-do list..." : "Updating to-dos..."}
					</TextShimmer>
				</div>
			</div>
		);
	}

	if (changes.type === "single" || changes.type === "multiple") {
		return (
			<div className="space-y-2 text-an-foreground/80 text-sm leading-relaxed">
				{newTodos.map((todo) => (
					<TodoListItem isPending={isPending} key={todo.content} todo={todo} />
				))}
			</div>
		);
	}

	return (
		<div className="space-y-2 text-an-foreground/80 text-sm leading-relaxed">
			{newTodos.map((todo) => (
				<TodoListItem isPending={isPending} key={todo.content} todo={todo} />
			))}
		</div>
	);
}, areToolPropsEqual);
