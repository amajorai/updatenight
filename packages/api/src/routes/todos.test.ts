import { afterAll, beforeEach, describe, expect, it, mock } from "bun:test";
import { savedEnv } from "@updatenight/config/testing/saved-env";
import type { Doc } from "@updatenight/db/testing/memory-mongo";
import {
	TODO_DONE_PAGE,
	TODO_MAX_LENGTH,
	TODO_MAX_OPEN,
	type TodoEntry,
	type TodoListResult,
} from "@updatenight/types/todos";
import { memoryId, memoryModel } from "../../test-fixtures/memory-model.ts";
import {
	appWithViewer,
	jsonInit,
	signedInGuards,
	type Viewer,
} from "../../test-fixtures/test-app.ts";
import { importedTodo, todoModels } from "../../test-fixtures/todo-models.ts";
import { fakeWriteBudget } from "../../test-fixtures/write-budget.ts";

// Public todo lists: who may read one, and what only its owner may change.
const SWITCHES = [
	"TODO_GITHUB_ENABLED",
	"GITHUB_PUBLIC_TOKEN",
	"GITHUB_CLIENT_ID",
	"GITHUB_CLIENT_SECRET",
] as const;
const saved = savedEnv(...SWITCHES);
afterAll(saved.restore);

const ADA_PROJECT = "66db0000000000000000bb01";
const BOB_PROJECT = "66db0000000000000000bb02";

let viewer: Viewer = null;
let accounts: { accountId: string; providerId: string }[] = [];
const models = todoModels();
const { items, switches } = models;
const profiles: Doc[] = [];
const reports: Doc[] = [];
const budget = fakeWriteBudget();

mock.module("@updatenight/auth", () => ({
	auth: {
		$context: Promise.resolve({
			internalAdapter: { findAccounts: async () => accounts },
		}),
	},
}));
mock.module("../middleware/guards.ts", () => signedInGuards(() => viewer));
mock.module("@updatenight/db", () => ({
	BuilderProfile: memoryModel(profiles),
	connectMongo: budget.connectMongo,
	Report: memoryModel(reports),
	ShowcaseProject: memoryModel([
		{
			_id: ADA_PROJECT,
			ownerId: "ada",
			status: "published",
			title: "Night engine",
		},
		{ _id: BOB_PROJECT, ownerId: "bob", status: "published", title: "Boat" },
	]),
	TodoGithub: models.TodoGithub,
	TodoItem: models.TodoItem,
	View: { collection: { createIndex: budget.createIndex } },
}));

const { todos } = await import("./todos.ts");
const app = appWithViewer("/todos", todos, () => viewer);

const member = (id: string): Viewer => ({
	email: `${id}@example.test`,
	id,
	role: "user",
});
const add = (body: unknown) => app.request("/todos", jsonInit("POST", body));
const change = (id: string, body: unknown) =>
	app.request(`/todos/${id}`, jsonInit("PATCH", body));
const remove = (id: string) => app.request(`/todos/${id}`, jsonInit("DELETE"));
const setGithub = (body: unknown) =>
	app.request("/todos/github", jsonInit("PUT", body));

async function read(handle = "ada"): Promise<TodoListResult> {
	const response = await app.request(`/todos/people/${handle}`);
	expect(response.status).toBe(200);
	return (await response.json()) as TodoListResult;
}

async function added(body: unknown): Promise<TodoEntry> {
	const response = await add(body);
	expect(response.status).toBe(201);
	return ((await response.json()) as { todo: TodoEntry }).todo;
}

function githubOn() {
	for (const name of SWITCHES) {
		process.env[name] = name === "TODO_GITHUB_ENABLED" ? "true" : "test-value";
	}
}

function openTodos(count: number) {
	for (let index = 0; index < count; index += 1) {
		items.push({
			_id: memoryId(),
			createdAt: new Date(),
			doneAt: null,
			source: "manual",
			text: `Todo ${index}`,
			userId: "ada",
		});
	}
}

beforeEach(() => {
	for (const name of SWITCHES) {
		delete process.env[name];
	}
	models.reset();
	budget.reset();
	reports.splice(0);
	accounts = [{ accountId: "583231", providerId: "github" }];
	profiles.splice(
		0,
		profiles.length,
		{ _id: memoryId(), handle: "ada", isPublic: true, userId: "ada" },
		{ _id: memoryId(), handle: "bob", isPublic: false, userId: "bob" }
	);
	viewer = member("ada");
});

describe("reading a todo list", () => {
	it("is open to a visitor for a public profile, without the owner's tools", async () => {
		githubOn();
		await added({ projectId: ADA_PROJECT, text: "Ship the engine" });
		viewer = null;
		const list = await read();
		expect(list).toMatchObject({
			counts: { done: 0, open: 1 },
			github: null,
			own: false,
			projects: [],
		});
		expect(list.open[0]).toMatchObject({
			doneAt: null,
			github: null,
			project: { id: ADA_PROJECT, title: "Night engine" },
			text: "Ship the engine",
		});
		expect(JSON.stringify(list)).not.toContain("userId");
	});

	it("shows a hidden profile's list to its owner only", async () => {
		expect((await app.request("/todos/people/bob")).status).toBe(404);
		expect((await app.request("/todos/people/nobody")).status).toBe(404);
		viewer = member("bob");
		expect((await read("bob")).own).toBe(true);
	});

	it("leaves out hidden items and the ones the reader reported", async () => {
		const reported = await added({ text: "Reported" });
		await added({ text: "Fine" });
		await added({ text: "Hidden" });
		(items.at(-1) as Doc).hiddenAt = new Date();
		reports.push({
			reporterId: "cy",
			targetId: reported.id,
			targetType: "todo",
		});
		viewer = member("cy");
		expect((await read()).open.map(({ text }) => text)).toEqual(["Fine"]);
		viewer = null;
		expect((await read()).open).toHaveLength(2);
	});

	it("pages through finished items, each once", async () => {
		for (let index = 0; index < TODO_DONE_PAGE + 5; index += 1) {
			items.push({
				_id: memoryId(),
				createdAt: new Date(),
				// Every two items were finished at the same moment.
				doneAt: new Date(Date.UTC(2026, 2, 1, 0, Math.floor(index / 2))),
				source: "manual",
				text: `Done ${index}`,
				userId: "ada",
			});
		}
		const first = await read();
		expect(first.done).toHaveLength(TODO_DONE_PAGE);
		const response = await app.request(
			`/todos/people/ada/done?cursor=${first.nextCursor}`
		);
		const second = (await response.json()) as TodoListResult;
		expect(second.nextCursor).toBeNull();
		const ids = [...first.done, ...second.done].map(({ id }) => id);
		expect(new Set(ids).size).toBe(TODO_DONE_PAGE + 5);
		const wrong = await app.request("/todos/people/ada/done?cursor=soon");
		expect(wrong.status).toBe(400);
	});
});

describe("adding a todo", () => {
	it("asks a visitor to sign in", async () => {
		viewer = null;
		expect((await add({ text: "Ship it" })).status).toBe(401);
		expect(items).toHaveLength(0);
	});

	it("keeps one clean line of text", async () => {
		const todo = await added({ text: "  Ship\n\nthe   engine " });
		expect(todo.text).toBe("Ship the engine");
	});

	it("refuses empty and too long text", async () => {
		expect((await add({ text: "  \n " })).status).toBe(400);
		const long = "x".repeat(TODO_MAX_LENGTH + 1);
		expect((await add({ text: long })).status).toBe(400);
	});

	it("takes only a project of the owner", async () => {
		const other = await add({ projectId: BOB_PROJECT, text: "Ship it" });
		expect(other.status).toBe(404);
		expect((await add({ projectId: "x", text: "Ship it" })).status).toBe(404);
		expect(items).toHaveLength(0);
	});

	it("needs a profile to show it on", async () => {
		viewer = member("cy");
		expect((await add({ text: "Ship it" })).status).toBe(409);
	});

	it("stops at the open limit and at the write limit", async () => {
		openTodos(TODO_MAX_OPEN);
		expect((await add({ text: "One more" })).status).toBe(409);
		items.splice(0);
		budget.spend();
		expect((await add({ text: "One more" })).status).toBe(429);
		expect(items).toHaveLength(0);
	});
});

describe("changing a todo", () => {
	it("ticks it with the date, keeps that date, and reopens it", async () => {
		const { id } = await added({ text: "Ship it" });
		expect((await change(id, { done: true })).status).toBe(200);
		const [done] = (await read()).done;
		expect(done?.doneAt).not.toBeNull();
		await change(id, { done: true });
		expect((await read()).done[0]?.doneAt).toBe(done?.doneAt ?? "");
		await change(id, { done: false });
		expect(await read()).toMatchObject({
			counts: { done: 0, open: 1 },
			done: [],
		});
	});

	it("changes the words and the project", async () => {
		const { id } = await added({ projectId: ADA_PROJECT, text: "Ship it" });
		const response = await change(id, { projectId: null, text: "Ship it now" });
		expect(await response.json()).toMatchObject({
			todo: { project: null, text: "Ship it now" },
		});
		expect((await change(id, { projectId: BOB_PROJECT })).status).toBe(404);
		expect((await change(id, {})).status).toBe(400);
	});

	it("does not reopen an item past the open limit", async () => {
		const { id } = await added({ text: "Ship it" });
		await change(id, { done: true });
		openTodos(TODO_MAX_OPEN);
		expect((await change(id, { done: false })).status).toBe(409);
	});

	it("is only for its owner", async () => {
		const { id } = await added({ text: "Ship it" });
		viewer = member("bob");
		expect((await change(id, { text: "Mine now" })).status).toBe(404);
		expect((await remove(id)).status).toBe(404);
		viewer = null;
		expect((await change(id, { done: true })).status).toBe(401);
		expect((await remove(id)).status).toBe(401);
		expect(items[0]).toMatchObject({ doneAt: null, text: "Ship it" });
	});

	it("deletes it, and answers 404 the second time", async () => {
		const { id } = await added({ text: "Ship it" });
		expect((await remove(id)).status).toBe(200);
		expect(items).toHaveLength(0);
		expect((await remove(id)).status).toBe(404);
		expect((await remove("not-an-id")).status).toBe(404);
	});
});

describe("items from GitHub", () => {
	it("keep their title and date, but take a project", async () => {
		githubOn();
		const item = importedTodo();
		items.push(item);
		const id = String(item._id);
		expect((await change(id, { text: "Better title" })).status).toBe(409);
		expect((await change(id, { done: false })).status).toBe(409);
		expect((await change(id, { projectId: ADA_PROJECT })).status).toBe(200);
		expect((await read()).done[0]).toMatchObject({
			github: {
				kind: "pull-request",
				repo: "example/engine",
				url: "https://github.com/example/engine/pull/7",
			},
			project: { title: "Night engine" },
		});
	});

	it("leave only their key when removed", async () => {
		githubOn();
		const item = importedTodo();
		items.push(item);
		expect((await remove(String(item._id))).status).toBe(200);
		expect((await read()).counts.done).toBe(0);
		expect(items[0]).toMatchObject({ sourceKey: "PR_1", text: "" });
		expect(items[0]).not.toHaveProperty("sourceRepo");
	});

	it("never show for a repository that is not public, or while the import is off here", async () => {
		githubOn();
		items.push(importedTodo({ repoHidden: true }));
		expect((await read()).counts.done).toBe(0);
		(items[0] as Doc).repoHidden = false;
		expect((await read()).counts.done).toBe(1);
		delete process.env.TODO_GITHUB_ENABLED;
		expect(await read()).toMatchObject({ counts: { done: 0 }, github: null });
	});
});

describe("the GitHub switch", () => {
	it("does not exist while the import is off on this server", async () => {
		expect((await setGithub({ enabled: true })).status).toBe(404);
		expect(switches).toHaveLength(0);
	});

	it("asks a visitor to sign in", async () => {
		githubOn();
		viewer = null;
		expect((await setGithub({ enabled: true })).status).toBe(401);
	});

	it("is off by default and needs GitHub as a sign-in method", async () => {
		githubOn();
		accounts = [{ accountId: "ada", providerId: "credential" }];
		expect((await read()).github).toMatchObject({
			enabled: false,
			linked: false,
		});
		expect((await setGithub({ enabled: true })).status).toBe(409);
		expect(switches).toHaveLength(0);
	});

	it("uses the account the sign-in proved, and starts now", async () => {
		githubOn();
		const before = Date.now();
		const response = await setGithub({ enabled: true, githubId: "1" });
		expect(await response.json()).toMatchObject({
			github: { enabled: true, imported: 0, lastSyncedAt: null, linked: true },
		});
		expect(switches[0]).toMatchObject({
			// No place left over from an earlier import.
			behindFrom: null,
			behindSince: null,
			githubId: "583231",
			userId: "ada",
		});
		const { enabledAt } = switches[0] as { enabledAt: Date };
		expect(enabledAt.getTime()).toBeGreaterThanOrEqual(before);
		// Asking again keeps the moment it started.
		await setGithub({ enabled: true });
		expect(switches).toHaveLength(1);
		expect((switches[0] as Doc).enabledAt).toEqual(enabledAt);
	});

	it("keeps or removes the imported items when it goes off", async () => {
		githubOn();
		await setGithub({ enabled: true });
		items.push(importedTodo());
		await added({ text: "My own" });
		const kept = await setGithub({ enabled: false });
		expect(await kept.json()).toMatchObject({
			github: { enabled: false, imported: 1 },
		});
		const removed = await setGithub({ enabled: false, removeImported: true });
		expect(await removed.json()).toMatchObject({ github: { imported: 0 } });
		expect(items.map(({ text }) => text)).toEqual(["My own"]);
	});
});
