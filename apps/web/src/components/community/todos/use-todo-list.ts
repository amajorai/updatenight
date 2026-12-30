"use client";

import type {
	TodoDonePage,
	TodoEntry,
	TodoGithubState,
	TodoListResult,
} from "@updatenight/types/todos";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from "@/src/lib/api";
import { apiErrorText, isOfflineError } from "@/src/lib/api-error";
import type { TodoValues } from "./todo-form";
import { withNewest, withOlder, withoutTodo, withTodo } from "./todo-state";

function failed(error: unknown, fallback: string) {
	const offline = isOfflineError(error) && error instanceof Error;
	toast.error(apiErrorText(error) ?? (offline ? error.message : fallback));
}

/**
 * The todo list of a profile and its changes. Each change is saved first and
 * shown from the answer, then the page reads again for the count on the tab.
 */
export function useTodoList(handle: string, initial: TodoListResult | null) {
	const router = useRouter();
	const [list, setList] = useState(initial);
	const [seen, setSeen] = useState(initial);
	const [loading, setLoading] = useState(false);
	// The page was read again: it brings the projects of now.
	if (seen !== initial) {
		setSeen(initial);
		setList(withNewest(list, initial));
	}
	const path = `/api/todos/people/${encodeURIComponent(handle)}`;

	const change = (next: (current: TodoListResult) => TodoListResult) =>
		setList((current) => (current ? next(current) : current));

	/** Runs one save; true when it worked. */
	async function save(work: () => Promise<void>, fallback: string) {
		try {
			await work();
			router.refresh();
			return true;
		} catch (error) {
			failed(error, fallback);
			return false;
		}
	}

	async function load(work: () => Promise<void>) {
		setLoading(true);
		try {
			await work();
		} catch (error) {
			failed(error, "The todos could not load. Try again.");
		} finally {
			setLoading(false);
		}
	}

	return {
		add: (values: TodoValues) =>
			save(async () => {
				const { todo } = await apiPost<{ todo: TodoEntry }>(
					"/api/todos",
					values
				);
				change((current) => withTodo(current, todo));
			}, "The todo could not be added. Try again."),
		drop: (id: string) => change((current) => withoutTodo(current, id)),
		list,
		loading,
		loadMore: () =>
			load(async () => {
				const page = await apiGet<TodoDonePage>(
					`${path}/done?cursor=${encodeURIComponent(list?.nextCursor ?? "")}`
				);
				change((current) => withOlder(current, page));
			}),
		reload: () => load(async () => setList(await apiGet<TodoListResult>(path))),
		remove: (id: string) =>
			save(async () => {
				await apiDelete(`/api/todos/${id}`);
				change((current) => {
					const imported = current.done.some(
						(todo) => todo.id === id && todo.github
					);
					const next = withoutTodo(current, id);
					return imported && next.github
						? {
								...next,
								github: {
									...next.github,
									imported: Math.max(0, next.github.imported - 1),
								},
							}
						: next;
				});
			}, "The todo could not be deleted. Try again."),
		switchGithub: (enabled: boolean, removeImported: boolean) =>
			save(async () => {
				const { github } = await apiPut<{ github: TodoGithubState }>(
					"/api/todos/github",
					{ enabled, removeImported }
				);
				if (removeImported) {
					setList(await apiGet<TodoListResult>(path));
				} else {
					change((current) => ({ ...current, github }));
				}
			}, "Your GitHub choice could not be saved. Try again."),
		update: (id: string, values: Partial<TodoValues> & { done?: boolean }) =>
			save(async () => {
				const { todo } = await apiPatch<{ todo: TodoEntry }>(
					`/api/todos/${id}`,
					values
				);
				change((current) => withTodo(current, todo));
			}, "The todo could not be saved. Try again."),
	};
}
