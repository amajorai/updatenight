import { afterAll, beforeEach, expect, mock, test } from "bun:test";
import { savedEnv } from "@updatenight/config/testing/saved-env";
import { cronPost } from "../../test-fixtures/cron-requests.ts";

const SWITCHES = [
	"TODO_GITHUB_ENABLED",
	"GITHUB_PUBLIC_TOKEN",
	"GITHUB_CLIENT_ID",
	"GITHUB_CLIENT_SECRET",
] as const;
const original = savedEnv("CRON_SECRET", ...SWITCHES);
const syncDueTodos = mock(async (_deps: unknown, _limit?: number) => ({
	checked: 2,
	failed: 0,
	imported: 3,
	limited: false,
}));

mock.module("@updatenight/db", () => ({ connectMongo: async () => ({}) }));
mock.module("../lib/todo-github-sync.ts", () => ({
	liveTodoSyncDeps: () => ({}),
	syncDueTodos,
}));

const { cron } = await import("./cron.ts");
const KEY = "cron-fixture-key";

beforeEach(() => {
	process.env.CRON_SECRET = KEY;
	for (const name of SWITCHES) {
		process.env[name] = name === "TODO_GITHUB_ENABLED" ? "true" : "test-value";
	}
	syncDueTodos.mockClear();
});

afterAll(original.restore);

test("the todo import runs only with the cron credential", async () => {
	expect((await cronPost(cron, "/todo-github")).status).toBe(401);
	expect(syncDueTodos).not.toHaveBeenCalled();
});

test("the todo import does nothing while it is off on this server", async () => {
	delete process.env.TODO_GITHUB_ENABLED;
	const response = await cronPost(cron, "/todo-github", KEY);
	expect(await response.json()).toEqual({ enabled: false, ok: true });
	expect(syncDueTodos).not.toHaveBeenCalled();
});

test("the todo import reports what it did and caps the members", async () => {
	const response = await cronPost(cron, "/todo-github?limit=5000", KEY);
	expect(await response.json()).toMatchObject({
		checked: 2,
		enabled: true,
		imported: 3,
	});
	expect(syncDueTodos.mock.calls[0]?.[1]).toBe(200);
	await cronPost(cron, "/todo-github?limit=no", KEY);
	expect(syncDueTodos.mock.calls[1]?.[1]).toBe(50);
});
