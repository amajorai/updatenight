import { beforeEach, describe, expect, it, mock } from "bun:test";
import type { Doc } from "@updatenight/db/testing/memory-mongo";
import { memoryModel } from "../../test-fixtures/memory-model.ts";
import {
	appWithViewer,
	jsonInit,
	roleGuards,
	type Viewer,
} from "../../test-fixtures/test-app.ts";
import { importedTodo, todoModels } from "../../test-fixtures/todo-models.ts";

// Reports of todo items, and hiding one from the review.
const TODO_ID = "66db0000000000000000aa01";

let viewer: Viewer = null;
const models = todoModels();
const reported: Doc[] = [];

mock.module("@updatenight/auth", () => ({ auth: {} }));
mock.module("../middleware/guards.ts", () => roleGuards(() => viewer));
mock.module("@updatenight/db", () => ({
	AuditLog: memoryModel([]),
	BuilderProfile: memoryModel([
		{ _id: "profile", displayName: "Ada", handle: "ada", userId: "ada" },
	]),
	CommunityPost: memoryModel([]),
	Entry: memoryModel([]),
	News: memoryModel([]),
	Report: memoryModel(reported, { createdAt: new Date() }),
	TodoItem: models.TodoItem,
}));

const { reports } = await import("./reports.ts");
const { admin } = await import("./admin.ts");
const app = appWithViewer("/reports", reports, () => viewer);
app.route("/admin", admin);

const as = (id: string, role = "user"): Viewer => ({
	email: `${id}@example.test`,
	id,
	role,
});
const report = (targetId: string) =>
	app.request(
		"/reports",
		jsonInit("POST", { reason: "spam", targetId, targetType: "todo" })
	);
const hide = () =>
	app.request(
		"/admin/reports/resolve",
		jsonInit("POST", {
			action: "hide",
			targetId: TODO_ID,
			targetType: "todo",
		})
	);

beforeEach(() => {
	models.reset();
	reported.splice(0);
	models.items.push(importedTodo({ _id: TODO_ID }));
	viewer = as("cy");
});

describe("reporting a todo", () => {
	it("takes a report of an item on a list", async () => {
		expect((await report(TODO_ID)).status).toBe(201);
		expect(reported[0]).toMatchObject({
			reporterId: "cy",
			targetId: TODO_ID,
			targetType: "todo",
		});
	});

	it("answers 404 for an item that is gone or not public", async () => {
		expect((await report("66db0000000000000000aaff")).status).toBe(404);
		(models.items[0] as Doc).repoHidden = true;
		expect((await report(TODO_ID)).status).toBe(404);
	});
});

describe("the review of a reported todo", () => {
	it("shows its words and whose list it is on, and hides it", async () => {
		await report(TODO_ID);
		viewer = as("66db0000000000000000aaaa", "admin");
		const list = await app.request("/admin/reports?status=open");
		expect(await list.text()).toContain("Make the engine faster");
		expect((await hide()).status).toBe(200);
		expect(models.items[0]?.hiddenAt).toBeInstanceOf(Date);
	});

	it("is not for members", async () => {
		expect((await hide()).status).toBe(403);
		expect(models.items[0]?.hiddenAt).toBeNull();
	});
});
