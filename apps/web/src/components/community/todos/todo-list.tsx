"use client";

import type { TodoEntry, TodoListResult } from "@updatenight/types/todos";
import { useConfirm } from "@updatenight/ui/components/confirm-dialog";
import { useTimeZone } from "@updatenight/ui/components/time-zone";
import { formatTime } from "@updatenight/ui/lib/time-zone";
import { cn } from "@updatenight/ui/lib/utils";
import type { ReactNode } from "react";
import {
	PANEL,
	SECONDARY_ACTION,
	SECTION_TITLE,
} from "@/src/components/gallery/gallery-classes";
import { TodoForm } from "./todo-form";
import { TodoGithubPanel } from "./todo-github";
import { TodoRow, type TodoRowActions } from "./todo-row";
import { hasDoneSection, isEmptyList, todoDays } from "./todo-state";
import { useTodoList } from "./use-todo-list";

function Note({ children }: { children: ReactNode }) {
	return (
		<div className="rounded-2xl bg-frame px-5 py-10 text-center text-[14px] text-foreground/60">
			{children}
		</div>
	);
}

/**
 * The Todos tab of a profile: what the person plans to do, then what they
 * finished, by day. The owner adds, ticks and changes items here.
 */
export function TodoList({
	handle,
	initial,
}: {
	handle: string;
	/** Null when the list could not load with the page. */
	initial: TodoListResult | null;
}) {
	const { confirm, dialog } = useConfirm();
	const { zone } = useTimeZone();
	const { list, loading, ...todos } = useTodoList(handle, initial);

	if (!list) {
		return (
			<Note>
				<p>The todos could not load.</p>
				<button
					className={cn(SECONDARY_ACTION, "mt-4 bg-background")}
					disabled={loading}
					onClick={todos.reload}
					type="button"
				>
					{loading ? "Loading" : "Try again"}
				</button>
			</Note>
		);
	}

	async function remove(todo: TodoEntry) {
		const imported = todo.github !== null;
		const sure = await confirm({
			actionLabel: imported ? "Remove from list" : "Delete todo",
			description: imported
				? `"${todo.text}" leaves your list and is not added again. Nothing changes on GitHub.`
				: `"${todo.text}" is deleted for good.`,
			destructive: true,
			title: imported ? "Remove this item?" : "Delete this todo?",
		});
		if (sure) {
			await todos.remove(todo.id);
		}
	}

	const { done, github, nextCursor, open, own, projects } = list;
	const actions: TodoRowActions = {
		onChange: (todo, change) => todos.update(todo.id, change),
		onDelete: remove,
		onReported: (todo) => todos.drop(todo.id),
	};
	const row = (todo: TodoEntry) => (
		<TodoRow
			actions={actions}
			key={todo.id}
			own={own}
			projects={projects}
			todo={todo}
		/>
	);

	return (
		<div className="space-y-8">
			{own && (
				<div className="space-y-3">
					<div className={PANEL}>
						<TodoForm
							onSubmit={todos.add}
							projects={projects}
							submitLabel="Add"
						/>
						<p className="mt-3 text-[13px] text-foreground/60">
							Everyone who can see your page can see your todos.
						</p>
					</div>
					{github && (
						<TodoGithubPanel onSwitch={todos.switchGithub} state={github} />
					)}
				</div>
			)}
			{isEmptyList(list) && (
				<Note>
					{own
						? "Your list is empty. Add the next thing you plan to do."
						: "No todos yet."}
				</Note>
			)}
			{open.length > 0 && (
				<section>
					<h2 className={SECTION_TITLE}>To do</h2>
					<ul className="mt-2">{open.map(row)}</ul>
				</section>
			)}
			{hasDoneSection(list) && (
				<section>
					<h2 className={SECTION_TITLE}>Done</h2>
					{todoDays(done, zone).map((day) => (
						<div className="mt-3" key={day.key}>
							<h3 className="text-[13px] text-foreground/60">
								<time dateTime={day.key}>
									{formatTime(day.at, "date", zone)}
								</time>
							</h3>
							<ul className="mt-1">{day.todos.map(row)}</ul>
						</div>
					))}
					{nextCursor && (
						<button
							className={`${SECONDARY_ACTION} mt-4`}
							disabled={loading}
							onClick={todos.loadMore}
							type="button"
						>
							{loading ? "Loading" : "Show older"}
						</button>
					)}
				</section>
			)}
			{dialog}
		</div>
	);
}
