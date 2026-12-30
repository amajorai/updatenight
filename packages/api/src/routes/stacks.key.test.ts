import { beforeEach, describe, expect, it } from "bun:test";
import { SHARED_STACK_ID_PATTERN } from "@updatenight/types/stack";
import {
	ADA,
	BOB,
	budgets,
	item,
	resetStacks,
	send,
	state,
	storedStack,
	TOOL_ID,
} from "../../test-fixtures/stacks-harness.ts";

const KEY = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const OTHER_KEY = "0f8fad5b-d9cb-469f-a165-70867728950e";

beforeEach(resetStacks);

const share = (stackKey?: string) =>
	send("POST", "", {
		title: "Mine",
		items: [item(TOOL_ID, "tool")],
		...(stackKey ? { stackKey } : {}),
	});

describe("sharing the same sending again", () => {
	it("answers the stack of the first request and makes no second one", async () => {
		state.viewer = ADA;
		const first = await share(KEY);
		const second = await share(KEY);
		const body = (await first.json()) as { id: string };

		expect(first.status).toBe(201);
		expect(body.id).toMatch(SHARED_STACK_ID_PATTERN);
		expect(second.status).toBe(200);
		expect(await second.json()).toEqual(body);
		expect(state.stacks).toHaveLength(1);
		expect(budgets.globalCount("stack-share")).toBe(1);
	});

	it("answers it also when the account holds 50 stacks by now", async () => {
		state.viewer = ADA;
		const first = await share(KEY);
		state.stacks.push(
			...Array.from({ length: 49 }, (_unused, index) =>
				storedStack({ publicId: `stack${String(index).padStart(7, "0")}` })
			)
		);
		const second = await share(KEY);

		expect(second.status).toBe(200);
		expect(await second.json()).toEqual(await first.json());
		expect(state.stacks).toHaveLength(50);
	});

	it("makes one stack for two requests at the same time", async () => {
		state.viewer = ADA;
		const answers = await Promise.all([share(KEY), share(KEY)]);
		const bodies = (await Promise.all(
			answers.map((answer) => answer.json())
		)) as { id: string }[];

		expect(answers.map(({ status }) => status).toSorted()).toEqual([200, 201]);
		expect(new Set(bodies.map(({ id }) => id)).size).toBe(1);
		expect(state.stacks).toHaveLength(1);
	});

	it("makes a stack of its own for another key", async () => {
		state.viewer = ADA;
		await share(KEY);
		const other = await share(OTHER_KEY);

		expect(other.status).toBe(201);
		expect(state.stacks).toHaveLength(2);
	});

	it("makes a stack of their own for another person with the same key", async () => {
		state.viewer = ADA;
		await share(KEY);
		state.viewer = BOB;
		const other = await share(KEY);

		expect(other.status).toBe(201);
		expect(state.stacks.map(({ ownerId }) => ownerId)).toEqual([
			"user-ada",
			"user-bob",
		]);
	});

	it("makes a new stack for every request without a key", async () => {
		state.viewer = ADA;
		await share();
		const second = await share();

		expect(second.status).toBe(201);
		expect(state.stacks).toHaveLength(2);
	});

	it("still shares when the id of the sending is taken by somebody else", async () => {
		state.viewer = ADA;
		await share(KEY);
		state.stacks = state.stacks.map((stack) => ({
			...stack,
			ownerId: "user-bob",
		}));
		const again = await share(KEY);

		expect(again.status).toBe(201);
		expect(state.stacks).toHaveLength(2);
		expect(new Set(state.stacks.map(({ publicId }) => publicId)).size).toBe(2);
	});

	it("refuses a key that is no uuid", async () => {
		state.viewer = ADA;
		const response = await share("again");

		expect(response.status).toBe(400);
		expect(state.stacks).toEqual([]);
	});
});
