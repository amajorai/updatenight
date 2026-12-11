import { beforeEach, describe, expect, it } from "bun:test";
import {
	ADA,
	BOB,
	budgets,
	GONE_ID,
	item,
	LATER,
	MCP_ID,
	NOW,
	resetStacks,
	send,
	state,
	storedStack,
} from "../../test-fixtures/stacks-harness.ts";

beforeEach(resetStacks);

describe("changing a shared stack", () => {
	it("is for signed-in people only", async () => {
		state.stacks = [storedStack()];
		const response = await send("PATCH", "/abcdefgh1234", { title: "Taken" });

		expect(response.status).toBe(401);
		expect(state.stacks[0]?.title).toBe("Ada's stack");
	});

	it("refuses somebody who is not the owner", async () => {
		state.stacks = [storedStack()];
		state.viewer = BOB;
		const response = await send("PATCH", "/abcdefgh1234", {
			title: "Taken",
			items: [item(MCP_ID, "mcp")],
		});

		expect(response.status).toBe(403);
		expect(await response.json()).toEqual({
			error: "Only the owner can change this stack.",
		});
		expect(state.stacks).toEqual([storedStack()]);
	});

	it("lets the owner change the title and the description", async () => {
		state.stacks = [storedStack()];
		state.viewer = ADA;
		const response = await send("PATCH", "/abcdefgh1234", {
			title: " Ada's  weekend stack ",
			description: "",
		});

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			createdAt: NOW.toISOString(),
			description: "",
			id: "abcdefgh1234",
			itemCount: 2,
			listed: false,
			title: "Ada's weekend stack",
			updatedAt: LATER.toISOString(),
		});
		expect(state.stacks[0]?.items).toHaveLength(2);
	});

	it("lets the owner replace the entries with what the catalog lists now", async () => {
		state.stacks = [storedStack()];
		state.viewer = ADA;
		const response = await send("PATCH", "/abcdefgh1234", {
			items: [item(MCP_ID, "mcp"), item(GONE_ID, "tool")],
		});

		expect(response.status).toBe(200);
		expect(state.stacks[0]?.title).toBe("Ada's stack");
		expect(state.stacks[0]?.items).toEqual([
			{
				entryId: MCP_ID,
				href: "/mcp/pier-mcp",
				kind: "mcp",
				name: "Pier MCP",
				slug: "pier-mcp",
				tagline: "Query your databases",
			},
		]);
	});

	it("keeps the entries when none of the new ones is in the catalog", async () => {
		state.stacks = [storedStack()];
		state.viewer = ADA;
		const response = await send("PATCH", "/abcdefgh1234", {
			items: [item(GONE_ID, "tool")],
		});

		expect(response.status).toBe(400);
		expect(state.stacks).toEqual([storedStack()]);
	});

	it("refuses a change of nothing, and an id nobody has", async () => {
		state.stacks = [storedStack()];
		state.viewer = ADA;
		const empty = await send("PATCH", "/abcdefgh1234", {});
		const unknown = await send("PATCH", "/zzzzzzzz9999", { title: "New" });

		expect(empty.status).toBe(400);
		expect(unknown.status).toBe(404);
	});

	it("answers 429 when the write budget is used up", async () => {
		state.stacks = [storedStack()];
		state.viewer = ADA;
		budgets.setGlobalCount("stack-share", 2000);
		const response = await send("PATCH", "/abcdefgh1234", { title: "New" });

		expect(response.status).toBe(429);
		expect(state.stacks[0]?.title).toBe("Ada's stack");
	});
});

describe("deleting a shared stack", () => {
	it("is for signed-in people only", async () => {
		state.stacks = [storedStack()];
		const response = await send("DELETE", "/abcdefgh1234");

		expect(response.status).toBe(401);
		expect(state.stacks).toHaveLength(1);
	});

	it("refuses somebody who is not the owner", async () => {
		state.stacks = [storedStack()];
		state.viewer = BOB;
		const response = await send("DELETE", "/abcdefgh1234");

		expect(response.status).toBe(403);
		expect(state.stacks).toHaveLength(1);
	});

	it("removes the owner's stack, so its link answers 404", async () => {
		state.stacks = [storedStack()];
		state.viewer = ADA;
		const response = await send("DELETE", "/abcdefgh1234");
		const after = await send("GET", "/abcdefgh1234");

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ ok: true });
		expect(state.stacks).toEqual([]);
		expect(after.status).toBe(404);
	});

	it("answers 404 for an id nobody has", async () => {
		state.viewer = ADA;
		const response = await send("DELETE", "/zzzzzzzz9999");

		expect(response.status).toBe(404);
	});
});
