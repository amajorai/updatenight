import { beforeEach, describe, expect, it } from "bun:test";
import {
	ADA,
	BOB,
	COMPONENT_ID,
	GONE_ID,
	NOW,
	resetStacks,
	send,
	state,
	storedStack,
	TOOL_ID,
} from "../../test-fixtures/stacks-harness.ts";

beforeEach(resetStacks);

describe("the public page of a shared stack", () => {
	it("answers the stack to a visitor, with live entries and the owner's public name", async () => {
		state.stacks = [storedStack()];
		const response = await send("GET", "/abcdefgh1234");
		const body = (await response.json()) as {
			items: Record<string, unknown>[];
		};

		expect(response.status).toBe(200);
		expect(response.headers.get("Cache-Control")).toBe("private, no-store");
		expect(body).toMatchObject({
			createdAt: NOW.toISOString(),
			description: "What I build with",
			id: "abcdefgh1234",
			mine: false,
			owner: { handle: "ada-builds", name: "Ada" },
			title: "Ada's stack",
			updatedAt: NOW.toISOString(),
		});
		// The entry the catalog still lists comes with its card data and maker.
		expect(body.items[0]).toEqual({
			entry: {
				_id: TOOL_ID,
				brand: {
					_id: "brand-acme",
					logo: "https://cdn.example.test/acme.png",
					name: "Acme",
					slug: "acme",
					verified: true,
				},
				brandId: "brand-acme",
				kind: "tool",
				name: "Harbor",
				slug: "harbor",
				status: "published",
				tagline: "Ship from any agent",
			},
			entryId: TOOL_ID,
			href: "/tools/harbor",
			kind: "tool",
			name: "Harbor (old name)",
			tagline: "Ship from any agent",
		});
		// The one that left the catalog keeps the name it was shared with.
		expect(body.items[1]).toEqual({
			entryId: GONE_ID,
			href: "/tools/sunk",
			kind: "tool",
			name: "Sunk",
			tagline: "It was good",
		});
	});

	it("names the library of a single component", async () => {
		state.stacks = [
			storedStack({
				items: [
					{
						entryId: COMPONENT_ID,
						href: "/libraries/dock-ui/button",
						kind: "component",
						name: "Button",
						slug: "dock-ui-button",
						tagline: "A button",
					},
				],
			}),
		];
		const response = await send("GET", "/abcdefgh1234");
		const body = (await response.json()) as {
			items: Array<{ entry?: { library?: unknown } }>;
		};

		expect(body.items[0]?.entry?.library).toEqual({
			name: "Dock UI",
			slug: "dock-ui",
		});
	});

	it("gives away nothing private of the owner", async () => {
		state.stacks = [storedStack()];
		state.account = {
			email: "ada@example.test",
			image: "https://cdn.example.test/a.png",
			name: "Ada Account",
		} as { name?: string };
		const text = await (await send("GET", "/abcdefgh1234")).text();

		expect(text).not.toContain("user-ada");
		expect(text).not.toContain("ownerId");
		expect(text).not.toContain("example.test/a.png");
		expect(text).not.toContain("ada@example.test");
	});

	it("leaves out the profile link while the owner's profile is hidden", async () => {
		state.stacks = [storedStack()];
		state.profile = {
			displayName: "Ada",
			handle: "ada-builds",
			isPublic: false,
		};
		const body = (await (await send("GET", "/abcdefgh1234")).json()) as {
			owner: unknown;
		};

		expect(body.owner).toEqual({ name: "Ada" });
	});

	it("names the account when the owner has no profile", async () => {
		state.stacks = [storedStack()];
		state.profile = null;
		const named = (await (await send("GET", "/abcdefgh1234")).json()) as {
			owner: unknown;
		};
		state.account = null;
		const nameless = (await (await send("GET", "/abcdefgh1234")).json()) as {
			owner: unknown;
		};

		expect(named.owner).toEqual({ name: "Ada Account" });
		expect(nameless.owner).toEqual({ name: "Update Night member" });
	});

	it("still answers a stack whose owner id is not an account id", async () => {
		state.stacks = [storedStack({ ownerId: "legacy-owner" })];
		state.profile = null;
		const response = await send("GET", "/abcdefgh1234");
		const body = (await response.json()) as { owner: unknown };

		expect(response.status).toBe(200);
		expect(body.owner).toEqual({ name: "Update Night member" });
		expect(state.accountLookups).toEqual([]);
	});

	it("says whose stack it is only to the owner", async () => {
		state.stacks = [storedStack()];
		state.viewer = BOB;
		const other = (await (await send("GET", "/abcdefgh1234")).json()) as {
			mine: boolean;
		};
		state.viewer = ADA;
		const own = (await (await send("GET", "/abcdefgh1234")).json()) as {
			mine: boolean;
		};

		expect(other.mine).toBe(false);
		expect(own.mine).toBe(true);
	});

	it("answers 404 for an id nobody has, and reads nothing for one no link can have", async () => {
		state.stacks = [storedStack()];
		const unknown = await send("GET", "/zzzzzzzz9999");
		const malformed = await send("GET", "/Not-An-Id");

		expect(unknown.status).toBe(404);
		expect(await unknown.json()).toEqual({ error: "Stack not found." });
		expect(malformed.status).toBe(404);
		expect(state.lookups).toEqual(["zzzzzzzz9999"]);
	});
});
