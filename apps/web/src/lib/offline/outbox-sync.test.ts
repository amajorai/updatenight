import { beforeEach, describe, expect, mock, test } from "bun:test";
import type { OutboxAction } from "./outbox";

const apiDelete = mock(
	(_path: string): Promise<unknown> => Promise.resolve({ ok: true })
);
const apiPost = mock(
	(_path: string, _body?: unknown): Promise<unknown> => Promise.resolve({})
);
mock.module("../api", () => ({ apiDelete, apiPost }));

const { replayOutbox, sendOutboxAction } = await import("./outbox-sync");

function action(kind: "save" | "unsave", entryId = "entry/1"): OutboxAction {
	return {
		action: kind,
		createdAt: 1_800_000_000_000,
		entryId,
		id: 1,
		userHash: "a".repeat(64),
	};
}

beforeEach(() => {
	apiDelete.mockClear();
	apiPost.mockClear();
});

describe("sending one waiting action", () => {
	test("a save posts the entry without folders", async () => {
		expect(await sendOutboxAction(action("save"))).toEqual({ type: "done" });
		expect(apiPost).toHaveBeenCalledWith("/api/library/saves", {
			collectionIds: [],
			entryId: "entry/1",
		});
		expect(apiDelete).not.toHaveBeenCalled();
	});

	test("an unsave removes the save by its entry, encoded", async () => {
		expect(await sendOutboxAction(action("unsave"))).toEqual({
			type: "done",
		});
		expect(apiDelete).toHaveBeenCalledWith(
			"/api/library/saves/by-entry/entry%2F1"
		);
		expect(apiPost).not.toHaveBeenCalled();
	});

	test("a failure is sorted into done, rejected or retry", async () => {
		apiDelete.mockRejectedValueOnce(new Error("API error 404: /x"));
		expect(await sendOutboxAction(action("unsave"))).toEqual({
			type: "done",
		});

		apiPost.mockRejectedValueOnce(new Error("API error 402: /x"));
		expect(await sendOutboxAction(action("save"))).toEqual({
			status: 402,
			type: "rejected",
		});

		apiPost.mockRejectedValueOnce(new TypeError("Failed to fetch"));
		expect(await sendOutboxAction(action("save"))).toEqual({ type: "retry" });
	});
});

describe("replay guard", () => {
	test("nothing runs without a signed-in user or without IndexedDB", async () => {
		expect(await replayOutbox("")).toBeNull();
		// The test runtime has no IndexedDB, like a browser without storage.
		expect(await replayOutbox("user-1")).toBeNull();
		expect(apiPost).not.toHaveBeenCalled();
		expect(apiDelete).not.toHaveBeenCalled();
	});
});
