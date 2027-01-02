import { describe, expect, test } from "bun:test";
import type { PendingAction } from "./pending-action";
import {
	isOpenAction,
	type OpenAction,
	offerOpen,
	takeOpen,
} from "./pending-open";

const NOW = 1_800_000_000_000;
const POST: OpenAction = { do: "post" };
const isPost = (
	action: OpenAction
): action is Extract<OpenAction, { do: "post" }> => action.do === "post";
const isMessage = (
	action: OpenAction
): action is Extract<OpenAction, { do: "message" }> => action.do === "message";

describe("actions that open a box", () => {
	test("are the ones with something left to write", () => {
		const id = "65f0c0ffee00000000000001";
		const open = (action: PendingAction) => isOpenAction(action);
		expect(open(POST)).toBe(true);
		expect(open({ do: "message", handle: "ada" })).toBe(true);
		expect(open({ do: "reply", to: null })).toBe(true);
		expect(open({ do: "like-post", id })).toBe(false);
		expect(open({ do: "save-entry", id })).toBe(false);
	});

	test("go to the box they belong to, once", () => {
		offerOpen(POST, "/", NOW);
		expect(takeOpen(isMessage, "/", NOW)).toBeNull();
		expect(takeOpen(isPost, "/", NOW)).toEqual(POST);
		expect(takeOpen(isPost, "/", NOW)).toBeNull();
	});

	test("do not open on another page, or much later", () => {
		offerOpen(POST, "/", NOW);
		expect(takeOpen(isPost, "/news", NOW)).toBeNull();
		offerOpen(POST, "/", NOW);
		expect(takeOpen(isPost, "/", NOW + 15_001)).toBeNull();
		expect(takeOpen(isPost, "/", NOW)).toBeNull();
	});
});
