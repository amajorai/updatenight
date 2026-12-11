import { beforeEach, describe, expect, it } from "bun:test";
import { SHARED_STACK_ID_PATTERN } from "@updatenight/types/stack";
import {
	ADA,
	budgets,
	COMPONENT_ID,
	DRAFT_ID,
	GONE_ID,
	item,
	MCP_ID,
	NOW,
	resetStacks,
	send,
	state,
	storedStack,
	TOOL_ID,
} from "../../test-fixtures/stacks-harness.ts";

beforeEach(resetStacks);

describe("sharing a stack", () => {
	it("is for signed-in people only", async () => {
		const response = await send("POST", "", {
			title: "Mine",
			items: [item(TOOL_ID, "tool")],
		});

		expect(response.status).toBe(401);
		expect(state.stacks).toEqual([]);
	});

	it("stores the entries as the catalog names them, under a new link id", async () => {
		state.viewer = ADA;
		const response = await send("POST", "", {
			title: "  My   agent stack ",
			description: " What I\nbuild with ",
			items: [
				item(TOOL_ID, "tool"),
				item(COMPONENT_ID, "component"),
				item(MCP_ID, "mcp"),
			],
		});
		const body = (await response.json()) as Record<string, unknown>;

		expect(response.status).toBe(201);
		expect(body).toEqual({
			createdAt: NOW.toISOString(),
			description: "What I build with",
			id: expect.stringMatching(SHARED_STACK_ID_PATTERN),
			itemCount: 3,
			listed: false,
			title: "My agent stack",
			updatedAt: NOW.toISOString(),
		});
		expect(state.stacks).toEqual([
			{
				createdAt: NOW,
				description: "What I build with",
				items: [
					{
						entryId: TOOL_ID,
						href: "/tools/harbor",
						kind: "tool",
						name: "Harbor",
						slug: "harbor",
						tagline: "Ship from any agent",
					},
					{
						entryId: COMPONENT_ID,
						href: "/libraries/dock-ui/button",
						kind: "component",
						name: "Button",
						slug: "dock-ui-button",
						tagline: "A button",
					},
					{
						entryId: MCP_ID,
						href: "/mcp/pier-mcp",
						kind: "mcp",
						name: "Pier MCP",
						slug: "pier-mcp",
						tagline: "Query your databases",
					},
				],
				listed: false,
				ownerId: "user-ada",
				publicId: body.id as string,
				title: "My agent stack",
				updatedAt: NOW,
			},
		]);
	});

	it("never stores the notes of a Stack or text of the caller's own", async () => {
		state.viewer = ADA;
		const response = await send("POST", "", {
			title: "Mine",
			instructions: "My private project notes",
			projectInstructions: "Also private",
			items: [
				{
					...item(TOOL_ID, "tool"),
					href: "/tools/somewhere-else",
					instructions: "Use the staging key",
					name: "A name I made up",
					tagline: "A line I made up",
				},
			],
		});

		expect(response.status).toBe(201);
		const stored = JSON.stringify(state.stacks);
		expect(stored).not.toContain("private");
		expect(stored).not.toContain("staging");
		expect(stored).not.toContain("made up");
		expect(stored).not.toContain("somewhere-else");
		expect(state.stacks[0]?.items).toHaveLength(1);
	});

	it("leaves out entries that are unknown, unpublished, of another kind or named twice", async () => {
		state.viewer = ADA;
		const response = await send("POST", "", {
			title: "Mine",
			items: [
				item(GONE_ID, "tool"),
				item(DRAFT_ID, "tool"),
				item(MCP_ID, "tool"),
				item(TOOL_ID, "tool"),
				item(TOOL_ID.toUpperCase(), "tool"),
			],
		});

		expect(response.status).toBe(201);
		expect(state.stacks[0]?.items.map((stored) => stored.entryId)).toEqual([
			TOOL_ID,
		]);
	});

	it("answers 400 when none of the entries is in the catalog", async () => {
		state.viewer = ADA;
		const response = await send("POST", "", {
			title: "Mine",
			items: [item(GONE_ID, "tool"), item(DRAFT_ID, "tool")],
		});

		expect(response.status).toBe(400);
		expect(await response.json()).toEqual({
			error: "None of these items are in the catalog.",
		});
		expect(state.stacks).toEqual([]);
	});

	it.each([
		["no title", { title: "   ", items: [item(TOOL_ID, "tool")] }],
		[
			"a title over 80 characters",
			{ title: "t".repeat(81), items: [item(TOOL_ID, "tool")] },
		],
		[
			"a description over 280 characters",
			{
				title: "Mine",
				description: "d".repeat(281),
				items: [item(TOOL_ID, "tool")],
			},
		],
		["no entries", { title: "Mine", items: [] }],
		[
			"more than 100 entries",
			{
				title: "Mine",
				items: Array.from({ length: 101 }, () => item(TOOL_ID, "tool")),
			},
		],
		[
			"an id that is no entry id",
			{ title: "Mine", items: [item("harbor", "tool")] },
		],
		[
			"a kind the catalog has not",
			{ title: "Mine", items: [item(TOOL_ID, "publisher")] },
		],
	])("refuses %s", async (_name, body) => {
		state.viewer = ADA;
		const response = await send("POST", "", body);

		expect(response.status).toBe(400);
		expect(state.stacks).toEqual([]);
	});

	it("stops at 50 shared stacks per account", async () => {
		state.viewer = ADA;
		state.stacks = Array.from({ length: 50 }, (_unused, index) =>
			storedStack({ publicId: `stack${String(index).padStart(7, "0")}` })
		);
		const response = await send("POST", "", {
			title: "One more",
			items: [item(TOOL_ID, "tool")],
		});

		expect(response.status).toBe(409);
		expect(await response.json()).toEqual({
			error: "You can share up to 50 stacks. Delete one to share another.",
		});
		expect(state.stacks).toHaveLength(50);
	});

	it("answers 429 when the write budget is used up", async () => {
		state.viewer = ADA;
		budgets.setGlobalCount("stack-share", 2000);
		const response = await send("POST", "", {
			title: "Mine",
			items: [item(TOOL_ID, "tool")],
		});

		expect(response.status).toBe(429);
		expect(await response.json()).toEqual({ error: "Too many requests" });
		expect(state.stacks).toEqual([]);
	});

	it("takes each share from the account's hourly budget", async () => {
		state.viewer = ADA;
		const statuses: number[] = [];
		for (let attempt = 0; attempt < 31; attempt += 1) {
			const response = await send("POST", "", {
				title: "Mine",
				items: [item(TOOL_ID, "tool")],
			});
			statuses.push(response.status);
		}

		expect(statuses.slice(0, 30).every((status) => status === 201)).toBe(true);
		expect(statuses[30]).toBe(429);
		expect(budgets.globalCount("stack-share")).toBe(30);
	});

	it("tries another id when the new one is taken", async () => {
		state.viewer = ADA;
		state.duplicateIds = 2;
		const response = await send("POST", "", {
			title: "Mine",
			items: [item(TOOL_ID, "tool")],
		});

		expect(response.status).toBe(201);
		expect(state.stacks).toHaveLength(1);
	});
});

describe("my shared stacks", () => {
	it("is for signed-in people only", async () => {
		const response = await send("GET", "/mine");

		expect(response.status).toBe(401);
	});

	it("lists only the caller's stacks, last changed first", async () => {
		state.viewer = ADA;
		state.stacks = [
			storedStack(),
			storedStack({ ownerId: "user-bob", publicId: "bobsstack000" }),
		];
		const response = await send("GET", "/mine");

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			items: [
				{
					createdAt: NOW.toISOString(),
					description: "What I build with",
					id: "abcdefgh1234",
					itemCount: 2,
					listed: false,
					title: "Ada's stack",
					updatedAt: NOW.toISOString(),
				},
			],
		});
		expect(state.finds.at(-1)).toMatchObject({
			filter: { ownerId: "user-ada" },
			limit: 50,
			sort: { updatedAt: -1 },
		});
	});
});
