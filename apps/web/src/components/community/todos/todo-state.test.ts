import { describe, expect, it } from "bun:test";
import type { TodoEntry, TodoListResult } from "@updatenight/types/todos";
import {
	hasDoneSection,
	isEmptyList,
	todoDays,
	withNewest,
	withOlder,
	withoutTodo,
	withTodo,
} from "./todo-state";

function todo(id: string, day: number, doneAt: string | null = null) {
	return {
		createdAt: `2026-03-0${day}T08:00:00.000Z`,
		doneAt,
		github: null,
		id,
		project: null,
		text: `Todo ${id}`,
	} satisfies TodoEntry;
}

const LIST: TodoListResult = {
	counts: { done: 5, open: 2 },
	done: [todo("d", 1, "2026-03-05T10:00:00.000Z")],
	github: null,
	nextCursor: "next",
	open: [todo("b", 2), todo("a", 1)],
	own: true,
	projects: [],
};

const ids = (todos: TodoEntry[]) => todos.map(({ id }) => id);

describe("the todo list on screen", () => {
	it("puts a new item first", () => {
		const next = withTodo(LIST, todo("c", 3));
		expect(ids(next.open)).toEqual(["c", "b", "a"]);
		expect(next.counts).toEqual({ done: 5, open: 3 });
	});

	it("moves a ticked item to done, and back to its place", () => {
		const ticked = withTodo(LIST, todo("a", 1, "2026-03-06T10:00:00.000Z"));
		expect(ids(ticked.open)).toEqual(["b"]);
		expect(ids(ticked.done)).toEqual(["a", "d"]);
		expect(ticked.counts).toEqual({ done: 6, open: 1 });
		const reopened = withTodo(ticked, todo("a", 1));
		expect(ids(reopened.open)).toEqual(["b", "a"]);
		expect(reopened.counts).toEqual(LIST.counts);
	});

	it("takes an item off and counts it once", () => {
		const next = withoutTodo(LIST, "d");
		expect(next.done).toEqual([]);
		expect(next.counts).toEqual({ done: 4, open: 2 });
		expect(withoutTodo(next, "d").counts).toEqual(next.counts);
	});

	it("keeps the finished part while older items are still to load", () => {
		const cleared = { ...withoutTodo(LIST, "d"), open: [] };
		expect(hasDoneSection(cleared)).toBe(true);
		expect(isEmptyList(cleared)).toBe(false);
		const last = { ...cleared, nextCursor: null };
		expect(hasDoneSection(last)).toBe(false);
		expect(isEmptyList(last)).toBe(true);
	});

	it("adds an older page without repeating an item", () => {
		const next = withOlder(LIST, {
			done: [...LIST.done, todo("e", 1, "2026-03-04T10:00:00.000Z")],
			nextCursor: null,
		});
		expect(ids(next.done)).toEqual(["d", "e"]);
		expect(next.nextCursor).toBeNull();
	});

	it("takes a project added meanwhile and keeps the items on screen", () => {
		const added = withOlder(withTodo(LIST, todo("c", 3)), {
			done: [todo("e", 1, "2026-03-04T10:00:00.000Z")],
			nextCursor: null,
		});
		const projects = [{ id: "p1", title: "Night Owl" }];
		expect(withNewest(added, { ...LIST, projects })).toEqual({
			...added,
			projects,
		});
	});

	it("starts from the page once it loads, and outlives one that fails", () => {
		expect(withNewest(null, LIST)).toBe(LIST);
		expect(withNewest(LIST, null)).toBe(LIST);
		expect(withNewest(null, null)).toBeNull();
	});
});

describe("the days of finished items", () => {
	it("follow the reader's time zone", () => {
		const done = [
			todo("late", 1, "2026-03-05T20:00:00.000Z"),
			todo("noon", 1, "2026-03-05T12:00:00.000Z"),
		];
		expect(todoDays(done, "UTC").map(({ key }) => key)).toEqual(["2026-03-05"]);
		// 20:00 UTC is already the next morning in Singapore.
		expect(
			todoDays(done, "Asia/Singapore").map(({ key, todos }) => [
				key,
				ids(todos),
			])
		).toEqual([
			["2026-03-06", ["late"]],
			["2026-03-05", ["noon"]],
		]);
	});
});
