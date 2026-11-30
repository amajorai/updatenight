import { describe, expect, test } from "bun:test";
import {
	classifySendError,
	describeNotSynced,
	hashUserId,
	isExpired,
	mergedAwayIds,
	mergeOutbox,
	OUTBOX_MAX_AGE_MS,
	type OutboxAction,
	type OutboxKind,
	type OutboxStore,
	pendingFor,
	replayOutboxWith,
	type SendResult,
} from "./outbox";
import { loadServiceWorker } from "./sw-harness";

const HASH_PATTERN = /^[0-9a-f]{64}$/;
const USER = "a".repeat(64);
const OTHER = "b".repeat(64);
const NOW = 1_800_000_000_000;

function act(
	id: number,
	entryId: string,
	action: OutboxKind,
	extra: Partial<OutboxAction> = {}
): OutboxAction {
	return {
		action,
		createdAt: NOW - 60_000 + id,
		entryId,
		id,
		userHash: USER,
		...extra,
	};
}

function memoryStore(initial: OutboxAction[]): OutboxStore & {
	rows: OutboxAction[];
} {
	const store = {
		rows: [...initial],
		add(action: OutboxAction) {
			store.rows.push(action);
			return Promise.resolve();
		},
		all() {
			return Promise.resolve([...store.rows]);
		},
		remove(ids: number[]) {
			store.rows = store.rows.filter((row) => !ids.includes(row.id ?? -1));
			return Promise.resolve();
		},
	};
	return store;
}

describe("outbox merge rules", () => {
	test("keeps one action per entry in the order they were made", () => {
		const merged = mergeOutbox([
			act(3, "c", "save"),
			act(1, "a", "save"),
			act(2, "b", "unsave"),
		]);
		expect(merged.map((item) => item.entryId)).toEqual(["a", "b", "c"]);
	});

	test("a later unsave cancels an earlier save and both go", () => {
		expect(mergeOutbox([act(1, "a", "save"), act(2, "a", "unsave")])).toEqual(
			[]
		);
	});

	test("a later save cancels an earlier unsave and both go", () => {
		expect(mergeOutbox([act(1, "a", "unsave"), act(2, "a", "save")])).toEqual(
			[]
		);
	});

	test("the same action twice counts once, the first one stays", () => {
		const merged = mergeOutbox([act(1, "a", "save"), act(2, "a", "save")]);
		expect(merged.map((item) => item.id)).toEqual([1]);
	});

	test("save, unsave, save leaves one save", () => {
		const merged = mergeOutbox([
			act(1, "a", "save"),
			act(2, "a", "unsave"),
			act(3, "a", "save"),
		]);
		expect(merged.map((item) => [item.id, item.action])).toEqual([[3, "save"]]);
	});

	test("actions of other entries are not touched by a cancel", () => {
		const merged = mergeOutbox([
			act(1, "a", "save"),
			act(2, "b", "save"),
			act(3, "a", "unsave"),
		]);
		expect(merged.map((item) => item.entryId)).toEqual(["b"]);
	});

	test("lists the ids the merge took out", () => {
		const ids = mergedAwayIds([
			act(1, "a", "save"),
			act(2, "a", "unsave"),
			act(3, "b", "save"),
			act(4, "b", "save"),
		]);
		expect(ids.sort()).toEqual([1, 2, 4]);
	});

	test("an action is given up after 7 days, not before", () => {
		expect(
			isExpired(
				act(1, "a", "save", { createdAt: NOW - OUTBOX_MAX_AGE_MS }),
				NOW
			)
		).toBe(false);
		expect(
			isExpired(
				act(1, "a", "save", { createdAt: NOW - OUTBOX_MAX_AGE_MS - 1 }),
				NOW
			)
		).toBe(true);
	});

	test("pending state of one entry is per user", () => {
		const rows = [act(1, "a", "save"), act(2, "b", "unsave")];
		expect(pendingFor(rows, "a", USER)).toBe("save");
		expect(pendingFor(rows, "b", USER)).toBe("unsave");
		expect(pendingFor(rows, "c", USER)).toBeNull();
		expect(pendingFor(rows, "a", OTHER)).toBeNull();
		expect(pendingFor(rows, "a", null)).toBeNull();
	});
});

describe("outbox send results", () => {
	test("a 4xx answer is final", () => {
		expect(classifySendError("save", new Error("API error 402: /x"))).toEqual({
			status: 402,
			type: "rejected",
		});
		expect(classifySendError("save", new Error("API error 401: /x"))).toEqual({
			status: 401,
			type: "rejected",
		});
	});

	test("no connection, a server fault, a timeout or a rate limit is tried again", () => {
		expect(classifySendError("save", new TypeError("Failed to fetch"))).toEqual(
			{ type: "retry" }
		);
		for (const status of [500, 503, 408, 429]) {
			expect(
				classifySendError("save", new Error(`API error ${status}: /x`))
			).toEqual({ type: "retry" });
		}
	});

	test("unsave of something that is gone and save of something saved count as done", () => {
		expect(classifySendError("unsave", new Error("API error 404: /x"))).toEqual(
			{ type: "done" }
		);
		expect(classifySendError("save", new Error("API error 409: /x"))).toEqual({
			type: "done",
		});
	});
});

describe("outbox replay", () => {
	test("sends in order and empties the outbox", async () => {
		const store = memoryStore([
			act(2, "b", "unsave"),
			act(1, "a", "save"),
			act(3, "c", "save"),
		]);
		const sent: string[] = [];
		const report = await replayOutboxWith({
			now: NOW,
			send: (action) => {
				sent.push(`${action.action}:${action.entryId}`);
				return Promise.resolve<SendResult>({ type: "done" });
			},
			store,
			userHash: USER,
		});
		expect(sent).toEqual(["save:a", "unsave:b", "save:c"]);
		expect(report.synced).toHaveLength(3);
		expect(store.rows).toEqual([]);
	});

	test("a cancelled pair is never sent", async () => {
		const store = memoryStore([act(1, "a", "save"), act(2, "a", "unsave")]);
		let calls = 0;
		await replayOutboxWith({
			now: NOW,
			send: () => {
				calls += 1;
				return Promise.resolve<SendResult>({ type: "done" });
			},
			store,
			userHash: USER,
		});
		expect(calls).toBe(0);
		expect(store.rows).toEqual([]);
	});

	test("stops at the first connection failure and keeps the rest in order", async () => {
		const store = memoryStore([
			act(1, "a", "save"),
			act(2, "b", "save"),
			act(3, "c", "save"),
		]);
		const sent: string[] = [];
		const report = await replayOutboxWith({
			now: NOW,
			send: (action) => {
				sent.push(action.entryId);
				return Promise.resolve<SendResult>(
					action.entryId === "b" ? { type: "retry" } : { type: "done" }
				);
			},
			store,
			userHash: USER,
		});
		expect(sent).toEqual(["a", "b"]);
		expect(report.waiting).toBe(2);
		expect(store.rows.map((row) => row.entryId)).toEqual(["b", "c"]);
	});

	test("a sender that throws counts as a connection failure", async () => {
		const store = memoryStore([act(1, "a", "save")]);
		const report = await replayOutboxWith({
			now: NOW,
			send: () => Promise.reject(new Error("boom")),
			store,
			userHash: USER,
		});
		expect(report.waiting).toBe(1);
		expect(store.rows).toHaveLength(1);
	});

	test("gives up on a 4xx answer and on an action older than 7 days, and goes on", async () => {
		const store = memoryStore([
			act(1, "old", "save", { createdAt: NOW - OUTBOX_MAX_AGE_MS - 5 }),
			act(2, "limit", "save"),
			act(3, "fine", "save"),
		]);
		const sent: string[] = [];
		const report = await replayOutboxWith({
			now: NOW,
			send: (action) => {
				sent.push(action.entryId);
				return Promise.resolve<SendResult>(
					action.entryId === "limit"
						? { status: 402, type: "rejected" }
						: { type: "done" }
				);
			},
			store,
			userHash: USER,
		});
		expect(sent).toEqual(["limit", "fine"]);
		expect(report.expired.map((item) => item.entryId)).toEqual(["old"]);
		expect(report.rejected.map((item) => item.action.entryId)).toEqual([
			"limit",
		]);
		expect(report.synced.map((item) => item.entryId)).toEqual(["fine"]);
		expect(store.rows).toEqual([]);
		expect(describeNotSynced(report)).toBe(
			"2 changes to your saved items could not be synced: your plan has reached its save limit, it waited longer than 7 days."
		);
	});

	test("actions of another user are dropped and never sent", async () => {
		const store = memoryStore([
			act(1, "a", "save", { userHash: OTHER }),
			act(2, "b", "save"),
		]);
		const sent: string[] = [];
		const report = await replayOutboxWith({
			now: NOW,
			send: (action) => {
				sent.push(action.entryId);
				return Promise.resolve<SendResult>({ type: "done" });
			},
			store,
			userHash: USER,
		});
		expect(sent).toEqual(["b"]);
		expect(report.foreign).toBe(1);
		expect(store.rows).toEqual([]);
	});

	test("with nobody signed in everything is dropped and nothing is sent", async () => {
		const store = memoryStore([act(1, "a", "save"), act(2, "b", "unsave")]);
		let calls = 0;
		const report = await replayOutboxWith({
			now: NOW,
			send: () => {
				calls += 1;
				return Promise.resolve<SendResult>({ type: "done" });
			},
			store,
			userHash: null,
		});
		expect(calls).toBe(0);
		expect(report.foreign).toBe(2);
		expect(store.rows).toEqual([]);
	});

	test("the page hashes a user id the same way as the worker", async () => {
		const worker = loadServiceWorker();
		for (const id of ["user-1", "a1B2c3", "68f0c0ffee"]) {
			expect(await hashUserId(id)).toBe(await worker.api.hashUserId(id));
		}
		expect(await hashUserId("user-1")).toMatch(HASH_PATTERN);
		expect(await hashUserId("user-1")).not.toBe(await hashUserId("user-2"));
	});

	test("sends nothing more once the signed-in user is another one", async () => {
		const store = memoryStore([
			act(1, "a", "save"),
			act(2, "b", "save"),
			act(3, "c", "unsave"),
		]);
		const sent: string[] = [];
		let checks = 0;
		const report = await replayOutboxWith({
			// The user changes after the first action was sent.
			isCurrentUser: () => {
				checks += 1;
				return Promise.resolve(checks === 1);
			},
			now: NOW,
			send: (action) => {
				sent.push(action.entryId);
				return Promise.resolve<SendResult>({ type: "done" });
			},
			store,
			userHash: USER,
		});
		expect(sent).toEqual(["a"]);
		expect(report.synced.map((action) => action.entryId)).toEqual(["a"]);
		expect(report.waiting).toBe(2);
		// The rest is left for the purge of the worker, it is not sent.
		expect(store.rows.map((row) => row.entryId)).toEqual(["b", "c"]);
	});

	test("a user check that fails counts as another user", async () => {
		const store = memoryStore([act(1, "a", "save")]);
		let calls = 0;
		const report = await replayOutboxWith({
			isCurrentUser: () => Promise.reject(new Error("no storage")),
			now: NOW,
			send: () => {
				calls += 1;
				return Promise.resolve<SendResult>({ type: "done" });
			},
			store,
			userHash: USER,
		});
		expect(calls).toBe(0);
		expect(report.waiting).toBe(1);
	});

	test("nothing to say when everything synced", async () => {
		const store = memoryStore([act(1, "a", "save")]);
		const report = await replayOutboxWith({
			now: NOW,
			send: () => Promise.resolve<SendResult>({ type: "done" }),
			store,
			userHash: USER,
		});
		expect(describeNotSynced(report)).toBeNull();
	});
});

describe("outbox report for the visitor", () => {
	const empty = {
		expired: [],
		foreign: 0,
		rejected: [],
		synced: [],
		waiting: 0,
	};

	test("names a sign-out and a refusal of the server, in the singular for one change", () => {
		expect(
			describeNotSynced({
				...empty,
				rejected: [{ action: act(1, "a", "save"), status: 401 }],
			})
		).toBe(
			"1 change to your saved items could not be synced: you are signed out."
		);
		expect(
			describeNotSynced({
				...empty,
				rejected: [
					{ action: act(1, "a", "save"), status: 401 },
					{ action: act(2, "b", "unsave"), status: 422 },
				],
			})
		).toBe(
			"2 changes to your saved items could not be synced: you are signed out, the server did not accept it."
		);
	});

	test("waiting and foreign actions are not reported as lost", () => {
		expect(describeNotSynced({ ...empty, foreign: 3, waiting: 2 })).toBeNull();
	});

	test("an outbox that can not be read sends nothing and reports nothing", async () => {
		let sent = 0;
		const report = await replayOutboxWith({
			now: NOW,
			send: () => {
				sent += 1;
				return Promise.resolve<SendResult>({ type: "done" });
			},
			store: {
				add: () => Promise.resolve(),
				all: () => Promise.reject(new Error("storage error")),
				remove: () => Promise.resolve(),
			},
			userHash: USER,
		});
		expect(sent).toBe(0);
		expect(report).toEqual(empty);
		expect(describeNotSynced(report)).toBeNull();
	});
});
