import { beforeEach, describe, expect, it, mock } from "bun:test";
import type { Doc } from "@updatenight/db/testing/memory-mongo";
import { importedTodo, todoModels } from "../../test-fixtures/todo-models.ts";
import type { DoneRead, GithubDone } from "./todo-github-read.ts";

const models = todoModels();
const { items, switches } = models;

mock.module("@updatenight/auth", () => ({ auth: {} }));
mock.module("@updatenight/db", () => ({
	TodoGithub: models.TodoGithub,
	TodoItem: models.TodoItem,
}));

const { TodoGithubLimitError } = await import("./todo-github-read.ts");
const { OVERLAP_MS, readFrom, SYNC_EVERY_MS, syncDueTodos } = await import(
	"./todo-github-sync.ts"
);

const NOW = new Date("2026-03-02T12:00:00.000Z");
const ENABLED_AT = new Date("2026-03-01T00:00:00.000Z");
const PULL: GithubDone = {
	doneAt: new Date("2026-03-02T08:00:00.000Z"),
	key: "PR_1",
	kind: "pull-request",
	repo: "example/engine",
	repoId: "R_1",
	title: "Make the engine faster",
	url: "https://github.com/example/engine/pull/7",
};

let linked: string[] = [];
let publicIds: string[] = [];
let now = NOW;
const log = mock((_line: string) => undefined);
const doneSince = mock(
	async (
		_id: string,
		_since: Date,
		_readOnFrom?: Date | null
	): Promise<DoneRead | null> => ({ items: [PULL], readOnFrom: null })
);
const deps = {
	github: {
		doneSince,
		publicRepos: async (ids: string[]) =>
			new Set(ids.filter((id) => publicIds.includes(id))),
	},
	linkedIds: async () => linked,
	log,
	now: () => now,
};

function member(fields: Doc = {}): Doc {
	const row = {
		_id: `switch-${switches.length}`,
		enabled: true,
		enabledAt: ENABLED_AT,
		githubId: "583231",
		lastSyncedAt: null,
		nextRunAt: new Date(NOW.getTime() - 1000),
		unlinked: false,
		userId: "ada",
		...fields,
	};
	switches.push(row);
	return row;
}

const later = () => {
	now = new Date(now.getTime() + SYNC_EVERY_MS);
};

beforeEach(() => {
	models.reset();
	linked = ["583231"];
	publicIds = ["R_1"];
	now = NOW;
	log.mockClear();
	doneSince.mockReset();
	doneSince.mockImplementation(async () => ({
		items: [PULL],
		readOnFrom: null,
	}));
});

describe("the todo import", () => {
	it("adds each finished item once", async () => {
		const row = member();
		expect(await syncDueTodos(deps)).toEqual({
			checked: 1,
			failed: 0,
			imported: 1,
			limited: false,
		});
		expect(items).toHaveLength(1);
		expect(items[0]).toMatchObject({
			doneAt: PULL.doneAt,
			source: "github",
			sourceKey: "PR_1",
			text: PULL.title,
			userId: "ada",
		});
		expect(row.lastSyncedAt).toEqual(NOW);
		// Not due again yet.
		expect((await syncDueTodos(deps)).checked).toBe(0);
		later();
		expect(await syncDueTodos(deps)).toMatchObject({ checked: 1, imported: 0 });
		expect(items).toHaveLength(1);
	});

	it("does not bring back an item its owner removed", async () => {
		member();
		items.push(importedTodo({ removedAt: NOW, text: "" }));
		expect((await syncDueTodos(deps)).imported).toBe(0);
		expect(items[0]).toMatchObject({ text: "" });
	});

	it("reads from the switch on, then with a small overlap", () => {
		expect(readFrom(ENABLED_AT, null)).toEqual(ENABLED_AT);
		const soon = new Date(ENABLED_AT.getTime() + 1000);
		expect(readFrom(ENABLED_AT, soon)).toEqual(ENABLED_AT);
		expect(readFrom(ENABLED_AT, NOW)).toEqual(
			new Date(NOW.getTime() - OVERLAP_MS)
		);
	});

	it("goes on where a run stopped, and starts fresh once it is through", async () => {
		const row = member({ lastSyncedAt: new Date("2026-03-02T09:00:00.000Z") });
		const since = new Date("2026-03-02T07:00:00.000Z");
		const stop = new Date("2026-03-02T10:00:00.000Z");
		doneSince.mockImplementationOnce(async () => ({
			items: [PULL],
			readOnFrom: stop,
		}));
		await syncDueTodos(deps);
		expect(doneSince.mock.calls[0]).toEqual(["583231", since, null]);
		expect(row).toMatchObject({
			behindFrom: stop,
			behindSince: since,
			lastSyncedAt: NOW,
		});
		later();
		doneSince.mockImplementationOnce(async () => ({
			items: [{ ...PULL, key: "PR_2" }],
			readOnFrom: null,
		}));
		await syncDueTodos(deps);
		// The same start as before: nothing between the two runs is left out.
		expect(doneSince.mock.calls[1]).toEqual(["583231", since, stop]);
		expect(row).toMatchObject({ behindFrom: null, behindSince: null });
		expect(items.map(({ sourceKey }) => sourceKey)).toEqual(["PR_1", "PR_2"]);
		const last = now;
		later();
		await syncDueTodos(deps);
		expect(doneSince.mock.calls[2]).toEqual([
			"583231",
			readFrom(ENABLED_AT, last),
			null,
		]);
	});

	it("keeps its place when a run fails", async () => {
		const stop = new Date("2026-03-02T10:00:00.000Z");
		const row = member({ behindFrom: stop, behindSince: ENABLED_AT });
		doneSince.mockImplementationOnce(() => Promise.reject(new Error("502")));
		await syncDueTodos(deps);
		expect(row).toMatchObject({ behindFrom: stop, behindSince: ENABLED_AT });
	});

	it("leaves members alone who have it off", async () => {
		member({ enabled: false, nextRunAt: null });
		expect((await syncDueTodos(deps)).checked).toBe(0);
		expect(doneSince).not.toHaveBeenCalled();
	});

	it("stops when that GitHub account is no longer a sign-in method", async () => {
		const row = member();
		linked = ["99"];
		expect((await syncDueTodos(deps)).imported).toBe(0);
		expect(doneSince).not.toHaveBeenCalled();
		expect(row).toMatchObject({
			enabled: false,
			nextRunAt: null,
			unlinked: true,
		});
	});

	it("takes back what a run added after the switch went off", async () => {
		const row = member();
		const { updateOne } = models.TodoItem;
		models.TodoItem.updateOne = (...args) => {
			row.enabled = false;
			return updateOne(...args);
		};
		expect((await syncDueTodos(deps)).imported).toBe(0);
		models.TodoItem.updateOne = updateOne;
		expect(items).toHaveLength(0);
	});

	it("hides items of a repository that turns private, and shows them again", async () => {
		member({ enabled: false });
		items.push(importedTodo());
		publicIds = [];
		await syncDueTodos(deps);
		expect(items[0]).toMatchObject({ repoHidden: true });
		publicIds = ["R_1"];
		(switches[0] as Doc).nextRunAt = now;
		await syncDueTodos(deps);
		expect(items[0]).toMatchObject({ repoHidden: false });
		expect(doneSince).not.toHaveBeenCalled();
	});

	it("goes on after one member fails, and stops at the GitHub limit", async () => {
		member();
		member({ userId: "bob" });
		doneSince.mockImplementationOnce(() => Promise.reject(new Error("502")));
		expect(await syncDueTodos(deps)).toMatchObject({
			checked: 2,
			failed: 1,
			imported: 1,
		});
		// The log names no member.
		expect(log.mock.calls[0]?.[0]).toBe("one member failed: 502");
		later();
		doneSince.mockImplementation(() =>
			Promise.reject(new TodoGithubLimitError())
		);
		expect(await syncDueTodos(deps)).toMatchObject({
			checked: 1,
			limited: true,
		});
	});
});
