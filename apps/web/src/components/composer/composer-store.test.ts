import { beforeEach, describe, expect, test } from "bun:test";
import { composerStore, resetComposerStoreForTests } from "./composer-store";

beforeEach(() => {
	resetComposerStoreForTests();
});

describe("composer store", () => {
	test("starts in post mode with the panel closed", () => {
		const state = composerStore.getState();
		expect(state.mode).toBe("post");
		expect(state.expanded).toBe(false);
		expect(state.pendingInsert).toBeNull();
	});

	test("setMode opens the panel for search and AI, closes it for post", () => {
		composerStore.setMode("search");
		expect(composerStore.getState().mode).toBe("search");
		expect(composerStore.getState().expanded).toBe(true);
		composerStore.setMode("post");
		expect(composerStore.getState().expanded).toBe(false);
	});

	test("setMode ignores unknown modes", () => {
		composerStore.setMode("chat" as never);
		expect(composerStore.getState().mode).toBe("post");
	});

	test("insertDraft queues the text and switches to post mode", () => {
		composerStore.setMode("search");
		composerStore.insertDraft("Try the v2 API");
		const { mode, pendingInsert } = composerStore.getState();
		expect(mode).toBe("post");
		expect(pendingInsert?.text).toBe("Try the v2 API");
	});

	test("the same text inserted twice gets a new id", () => {
		composerStore.insertDraft("hi");
		const first = composerStore.getState().pendingInsert?.id;
		composerStore.insertDraft("hi");
		expect(composerStore.getState().pendingInsert?.id).not.toBe(first);
	});

	test("insertDraft skips blank text", () => {
		composerStore.insertDraft("   ");
		expect(composerStore.getState().pendingInsert).toBeNull();
	});

	test("takePendingInsert only clears the insert it was given", () => {
		composerStore.insertDraft("one");
		const first = composerStore.getState().pendingInsert?.id ?? 0;
		composerStore.insertDraft("two");
		composerStore.takePendingInsert(first);
		expect(composerStore.getState().pendingInsert?.text).toBe("two");
		const second = composerStore.getState().pendingInsert?.id ?? 0;
		composerStore.takePendingInsert(second);
		expect(composerStore.getState().pendingInsert).toBeNull();
	});

	test("subscribers hear changes and not repeats", () => {
		let calls = 0;
		const stop = composerStore.subscribe(() => {
			calls += 1;
		});
		composerStore.setMode("search");
		composerStore.setMode("search");
		stop();
		composerStore.setMode("post");
		expect(calls).toBe(1);
	});

	test("context is stored as given and cleared with null", () => {
		composerStore.setContext({
			kind: "post",
			threadId: "p1",
			postId: "c2",
			title: "Launch notes",
		});
		expect(composerStore.getState().context?.threadId).toBe("p1");
		composerStore.setContext(null);
		expect(composerStore.getState().context).toBeNull();
	});

	test("getState returns the same object until the state changes", () => {
		const a = composerStore.getState();
		expect(composerStore.getState()).toBe(a);
		composerStore.setExpanded(true);
		expect(composerStore.getState()).not.toBe(a);
	});
});
