import { beforeEach, describe, expect, it } from "bun:test";
import type { AgentWriteToolName } from "@updatenight/types/agent";
import { fakeAgentTools } from "../../../test-fixtures/agent-fake-tools.ts";
import { memoryAgentStore } from "../../../test-fixtures/agent-memory-store.ts";
import {
	ACTION_TTL_MS,
	AgentConflictError,
	AgentCursorError,
	AgentNotFoundError,
} from "./agent-contract.ts";
import {
	CANCELLED_SUMMARY,
	createAgentService,
	EXPIRED_SUMMARY,
	OVER_BUDGET,
} from "./agent-service.ts";
import { AgentToolRefusal } from "./agent-tools.ts";

const OWNER = "owner-user";
const OTHER = "other-user";

const fake = fakeAgentTools();
const { applied, tools, undone } = fake;

let store = memoryAgentStore();
let clock = Date.parse("2026-12-10T08:00:00.000Z");
let budget = true;
let service = createAgentService({
	admit: async () => budget,
	now: () => new Date(clock),
	store,
	tools,
});

beforeEach(() => {
	store = memoryAgentStore();
	clock = Date.parse("2026-12-10T08:00:00.000Z");
	budget = true;
	fake.reset();
	service = createAgentService({
		admit: async () => budget,
		now: () => new Date(clock),
		store,
		tools,
	});
});

async function pending(
	tool: AgentWriteToolName = "postUpdate",
	userId = OWNER
) {
	const proposal = await service.proposeWrite(userId, tool, { text: "Notes" });
	if (!proposal.card) {
		throw new Error("Expected an approve card");
	}
	return proposal.card;
}

describe("proposals", () => {
	it("stores a card and writes nothing until approved", async () => {
		const proposal = await service.proposeWrite(OWNER, "postUpdate", {
			text: "Notes",
		});
		expect(proposal.card?.kind).toBe("create");
		expect(proposal.card?.changes).toEqual([{ label: "Text", after: "Notes" }]);
		expect(proposal.card?.expiresAt).toBe(
			new Date(clock + ACTION_TTL_MS).toISOString()
		);
		expect(proposal.output).toEqual({
			status: "pending",
			actionId: proposal.card?.actionId ?? "",
			title: "postUpdate Notes",
		});
		expect(applied).not.toHaveBeenCalled();
	});

	it("refuses bad input, a refusing tool and a used-up budget without storing", async () => {
		const bad = await service.proposeWrite(OWNER, "postUpdate", { text: 1 });
		expect(bad.output.status).toBe("refused");
		fake.state.prepareRefusal = new AgentToolRefusal("Not yours.");
		expect(
			(await service.proposeWrite(OWNER, "editPost", { text: "x" })).output
		).toEqual({ status: "refused", message: "Not yours." });
		fake.state.prepareRefusal = null;
		budget = false;
		expect(
			(await service.proposeWrite(OWNER, "postUpdate", { text: "x" })).output
		).toEqual({ status: "refused", message: OVER_BUDGET });
		expect(store.actions.size).toBe(0);
	});
});

describe("decisions", () => {
	it("applies an approval once; a second approval is used", async () => {
		const card = await pending();
		const first = await service.decide(OWNER, card.actionId, "approve");
		expect(first.status).toBe("done");
		expect(first.summary).toBe("postUpdate done");
		expect(first.undoId).toBeString();
		const second = await service.decide(OWNER, card.actionId, "approve");
		expect(second).toEqual({
			status: "used",
			summary: "postUpdate done",
			undoId: first.undoId as string,
		});
		expect(await service.decide(OWNER, card.actionId, "cancel")).toMatchObject({
			status: "used",
		});
		expect(applied).toHaveBeenCalledTimes(1);
		expect(applied).toHaveBeenCalledWith(OWNER, { text: "Notes" });
	});

	it("lets only one of parallel approvals apply", async () => {
		const card = await pending();
		const results = await Promise.all(
			Array.from({ length: 5 }, () =>
				service.decide(OWNER, card.actionId, "approve")
			)
		);
		expect(results.filter((result) => result.status === "done")).toHaveLength(
			1
		);
		expect(results.filter((result) => result.status === "used")).toHaveLength(
			4
		);
		expect(applied).toHaveBeenCalledTimes(1);
	});

	it("cancels without writing, and the card cannot be approved after", async () => {
		const card = await pending();
		expect(await service.decide(OWNER, card.actionId, "cancel")).toEqual({
			status: "cancelled",
			summary: CANCELLED_SUMMARY,
		});
		expect(await service.decide(OWNER, card.actionId, "approve")).toEqual({
			status: "used",
			summary: CANCELLED_SUMMARY,
		});
		expect(applied).not.toHaveBeenCalled();
	});

	it("expires a card after its time and never applies it", async () => {
		const card = await pending();
		clock += ACTION_TTL_MS;
		expect(
			(await service.describeActions(OWNER, [card.actionId]))[0]?.status
		).toBe("expired");
		expect(await service.decide(OWNER, card.actionId, "approve")).toEqual({
			status: "expired",
			summary: EXPIRED_SUMMARY,
		});
		expect(store.actions.get(card.actionId)?.status).toBe("expired");
		expect((await service.decide(OWNER, card.actionId, "approve")).status).toBe(
			"expired"
		);
		expect(applied).not.toHaveBeenCalled();
	});

	it("answers not found for another member's card and leaves it pending", async () => {
		const card = await pending();
		for (const decision of ["approve", "cancel"] as const) {
			await expect(
				service.decide(OTHER, card.actionId, decision)
			).rejects.toBeInstanceOf(AgentNotFoundError);
		}
		await expect(
			service.decide(OWNER, "f".repeat(24), "approve")
		).rejects.toBeInstanceOf(AgentNotFoundError);
		expect(await service.describeActions(OTHER, [card.actionId])).toEqual([]);
		expect(store.actions.get(card.actionId)?.status).toBe("pending");
		expect((await service.decide(OWNER, card.actionId, "approve")).status).toBe(
			"done"
		);
	});

	it("puts a card back after a refusal that may retry, and fails it otherwise", async () => {
		const card = await pending();
		fake.state.applyRefusal = new AgentToolRefusal("Too many writes.", true);
		const retry = await service
			.decide(OWNER, card.actionId, "approve")
			.catch((error: unknown) => error);
		expect(retry).toBeInstanceOf(AgentConflictError);
		expect((retry as AgentConflictError).retry).toBe(true);
		expect(store.actions.get(card.actionId)?.status).toBe("pending");

		fake.state.applyRefusal = new AgentToolRefusal("The post changed since.");
		const failed = await service
			.decide(OWNER, card.actionId, "approve")
			.catch((error: unknown) => error);
		expect((failed as AgentConflictError).retry).toBe(false);
		expect(store.actions.get(card.actionId)?.status).toBe("failed");
		fake.state.applyRefusal = null;
		expect(await service.decide(OWNER, card.actionId, "approve")).toEqual({
			status: "used",
			summary: "The post changed since.",
		});
		expect(applied).not.toHaveBeenCalled();
	});
});

describe("the ask-before-changes setting", () => {
	it("defaults to asking and is kept per member", async () => {
		expect(await service.getSettings(OWNER)).toEqual({ askBeforeWrites: true });
		await service.setSettings(OWNER, { askBeforeWrites: false });
		expect(await service.getSettings(OWNER)).toEqual({
			askBeforeWrites: false,
		});
		expect(await service.getSettings(OTHER)).toEqual({ askBeforeWrites: true });
	});

	it("saves a tool at once when off, but every other change still asks", async () => {
		await service.setSettings(OWNER, { askBeforeWrites: false });
		const saved = await service.proposeWrite(OWNER, "saveTool", {
			text: "Notes",
		});
		expect(saved.card).toBeNull();
		expect(saved.output).toMatchObject({
			status: "done",
			summary: "saveTool done",
		});
		expect(applied).toHaveBeenCalledTimes(1);

		for (const tool of [
			"postUpdate",
			"editPost",
			"deletePost",
			"unsaveTool",
			"requestTool",
			"changeDisplayName",
		] as const) {
			const proposal = await service.proposeWrite(OWNER, tool, { text: "x" });
			expect(proposal.card).not.toBeNull();
			expect(proposal.output.status).toBe("pending");
		}
		expect(applied).toHaveBeenCalledTimes(1);
	});

	it("still asks another member who did not turn it off", async () => {
		await service.setSettings(OWNER, { askBeforeWrites: false });
		expect(
			(await service.proposeWrite(OTHER, "postUpdate", { text: "x" })).card
		).not.toBeNull();
		expect(applied).not.toHaveBeenCalled();
	});
});

describe("undo and the activity log", () => {
	it("undoes a change once", async () => {
		const card = await pending();
		const done = await service.decide(OWNER, card.actionId, "approve");
		const undoId = done.undoId as string;
		expect(await service.undo(OWNER, undoId)).toEqual({
			status: "undone",
			summary: "Undid Notes",
		});
		expect(await service.undo(OWNER, undoId)).toMatchObject({ status: "used" });
		expect(undone).toHaveBeenCalledTimes(1);
		const page = await service.listActivity(OWNER);
		expect(page.items[0]?.canUndo).toBe(false);
		expect(page.items[0]?.undoneAt).toBeString();
	});

	it("refuses undo of a change without one, and of another member's row", async () => {
		const card = await pending("deletePost");
		const done = await service.decide(OWNER, card.actionId, "approve");
		expect(done.undoId).toBeUndefined();
		const [row] = (await service.listActivity(OWNER)).items;
		await expect(service.undo(OWNER, row?.id ?? "")).rejects.toBeInstanceOf(
			AgentConflictError
		);

		const own = await pending();
		const ownDone = await service.decide(OWNER, own.actionId, "approve");
		await expect(
			service.undo(OTHER, ownDone.undoId as string)
		).rejects.toBeInstanceOf(AgentNotFoundError);
		expect(undone).not.toHaveBeenCalled();
	});

	it("keeps the undo when reversing fails", async () => {
		const card = await pending();
		const undoId = (await service.decide(OWNER, card.actionId, "approve"))
			.undoId as string;
		fake.state.undoRefusal = new AgentToolRefusal("The post changed since.");
		await expect(service.undo(OWNER, undoId)).rejects.toBeInstanceOf(
			AgentConflictError
		);
		expect((await service.listActivity(OWNER)).items[0]?.canUndo).toBe(true);
		fake.state.undoRefusal = null;
		expect((await service.undo(OWNER, undoId)).status).toBe("undone");
	});

	it("refuses an undo over the budget before claiming it", async () => {
		const card = await pending();
		const undoId = (await service.decide(OWNER, card.actionId, "approve"))
			.undoId as string;
		budget = false;
		const error = await service.undo(OWNER, undoId).catch((e: unknown) => e);
		expect((error as AgentConflictError).retry).toBe(true);
		expect((await service.listActivity(OWNER)).items[0]?.canUndo).toBe(true);
	});

	it("pages the member's own rows newest first", async () => {
		await service.setSettings(OWNER, { askBeforeWrites: false });
		await service.setSettings(OTHER, { askBeforeWrites: false });
		for (let index = 0; index < 25; index++) {
			await service.proposeWrite(OWNER, "saveTool", { text: `n${index}` });
		}
		await service.proposeWrite(OTHER, "saveTool", { text: "theirs" });
		const first = await service.listActivity(OWNER);
		expect(first.items).toHaveLength(20);
		expect(first.items[0]?.sentence).toBe("Did saveTool n24");
		expect(first.nextCursor).toBe(first.items.at(-1)?.id ?? null);
		const second = await service.listActivity(OWNER, first.nextCursor ?? "");
		expect(second.items.map((item) => item.sentence)).toEqual(
			[4, 3, 2, 1, 0].map((index) => `Did saveTool n${index}`)
		);
		expect(second.nextCursor).toBeNull();
		const theirs = (await service.listActivity(OTHER)).items[0]?.id ?? "";
		await expect(service.listActivity(OWNER, theirs)).rejects.toBeInstanceOf(
			AgentCursorError
		);
	});
});
