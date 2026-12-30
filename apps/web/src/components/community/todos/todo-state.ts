import type {
	TodoDonePage,
	TodoEntry,
	TodoListResult,
} from "@updatenight/types/todos";
import { type TimeValue, zonedDayKey } from "@updatenight/ui/lib/time-zone";

/**
 * The todo list on screen after a change, so ticking an item moves it at
 * once. The order is the API's: open ones by the day they were added, done
 * ones by the day they were finished, latest first.
 */

function latestFirst(field: "createdAt" | "doneAt") {
	return (a: TodoEntry, b: TodoEntry) =>
		Date.parse(b[field] ?? "") - Date.parse(a[field] ?? "") ||
		b.id.localeCompare(a.id);
}

/** The list without an item: deleted, or reported by the viewer. */
export function withoutTodo(list: TodoListResult, id: string): TodoListResult {
	const open = list.open.filter((todo) => todo.id !== id);
	const done = list.done.filter((todo) => todo.id !== id);
	return {
		...list,
		counts: {
			done: list.counts.done - (list.done.length - done.length),
			open: list.counts.open - (list.open.length - open.length),
		},
		done,
		open,
	};
}

/** The list with a new or changed item in its place. */
export function withTodo(
	list: TodoListResult,
	todo: TodoEntry
): TodoListResult {
	const rest = withoutTodo(list, todo.id);
	if (todo.doneAt) {
		return {
			...rest,
			counts: { ...rest.counts, done: rest.counts.done + 1 },
			done: [...rest.done, todo].sort(latestFirst("doneAt")),
		};
	}
	return {
		...rest,
		counts: { ...rest.counts, open: rest.counts.open + 1 },
		open: [...rest.open, todo].sort(latestFirst("createdAt")),
	};
}

/** The list with an older page of finished items after it. */
export function withOlder(
	list: TodoListResult,
	page: TodoDonePage
): TodoListResult {
	const known = new Set(list.done.map((todo) => todo.id));
	return {
		...list,
		done: [...list.done, ...page.done.filter((todo) => !known.has(todo.id))],
		nextCursor: page.nextCursor,
	};
}

/**
 * The list after the server sent the page again: with the projects there are
 * now. The items stay, as the ones on screen can be newer or further down.
 */
export function withNewest(
	list: TodoListResult | null,
	newest: TodoListResult | null
): TodoListResult | null {
	if (!newest) {
		return list;
	}
	return list ? { ...list, projects: newest.projects } : newest;
}

/**
 * Older finished items can still be on the server after every one on screen
 * is deleted, so the section stays for its "Show older".
 */
export function hasDoneSection({ done, nextCursor }: TodoListResult): boolean {
	return done.length > 0 || nextCursor !== null;
}

/** Nothing to do and nothing finished, on screen or further down. */
export function isEmptyList(list: TodoListResult): boolean {
	return list.open.length === 0 && !hasDoneSection(list);
}

export interface TodoDay {
	/** An instant of that day, to write its date with. */
	at: TimeValue;
	/** The day as "2026-12-12". */
	key: string;
	todos: TodoEntry[];
}

/** Finished items by the day they were finished, as seen in a zone. */
export function todoDays(done: TodoEntry[], zone: string): TodoDay[] {
	const days: TodoDay[] = [];
	for (const todo of done) {
		const key = zonedDayKey(todo.doneAt, zone);
		const day = days.at(-1);
		if (day?.key === key) {
			day.todos.push(todo);
		} else {
			days.push({ at: todo.doneAt, key, todos: [todo] });
		}
	}
	return days;
}
