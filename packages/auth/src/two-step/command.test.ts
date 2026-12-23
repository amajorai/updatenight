import { beforeEach, describe, expect, it } from "bun:test";
import { runTwoStepCommand } from "./command.ts";
import { type MemoryTwoStep, memoryTwoStep } from "./memory-store.fixtures.ts";

const NOW = new Date("2026-12-22T12:00:00Z");
const IN_THREE_DAYS = new Date("2026-12-25T12:00:00Z");

let memory: MemoryTwoStep;
let lines: string[];
beforeEach(() => {
	memory = memoryTwoStep();
	lines = [];
});

const run = (...args: string[]) =>
	runTwoStepCommand(args, {
		findAccount: async (account) =>
			account === "ada@example.com" ? "user-000001" : null,
		log: (line) => lines.push(line),
		now: NOW,
		staff: async () => [{ app: false, id: "user-000001" }],
		store: memory.store,
	});

describe("the two-step command", () => {
	it("changes nothing without --write", async () => {
		expect(await run("--start")).toBe(0);
		expect(await run("--reset", "ada@example.com", "--reason", "Lost")).toBe(0);
		expect(memory.policy).toBeNull();
		expect(memory.resets).toEqual([]);
		expect(lines.join("\n")).not.toContain("Done");
	});

	it("starts the rule at once, or spares the staff of that day for some days", async () => {
		expect(await run("--start", "--write")).toBe(0);
		expect(memory.policy?.enforceAt).toEqual(NOW);
		memory = memoryTwoStep();
		expect(await run("--start", "--days", "3", "--write")).toBe(0);
		expect(memory.policy).toEqual({
			enforceAt: IN_THREE_DAYS,
			noticeUserIds: ["user-000001"],
		});
		expect(await run("--start", "--days", "9", "--write")).toBe(1);
		expect(memory.policy?.enforceAt).toEqual(IN_THREE_DAYS);
	});

	it("moves the day until which staff are spared and removes the rule", async () => {
		expect(await run("--enforce-at", "2026-12-23", "--write")).toBe(1);
		await run("--start", "--write");
		expect(await run("--enforce-at", "soon", "--write")).toBe(1);
		expect(await run("--enforce-at", "2026-12-23", "--write")).toBe(0);
		expect(memory.policy?.enforceAt).toEqual(new Date("2026-12-23"));
		expect(await run("--off", "--write")).toBe(0);
		expect(memory.policy).toBeNull();
	});

	it("lets the only admin back in, with a reason that is written down", async () => {
		expect(await run("--reset", "ada@example.com", "--write")).toBe(1);
		expect(
			await run("--reset", "bob@example.com", "--reason", "Lost", "--write")
		).toBe(1);
		expect(memory.resets).toEqual([]);
		expect(
			await run("--reset", "ada@example.com", "--reason", "Lost", "--write")
		).toBe(0);
		expect(memory.resets).toEqual(["user-000001"]);
		expect(memory.audits[0]).toMatchObject({
			action: "two_step.reset",
			meta: { reason: "Lost", via: "server command" },
		});
	});

	it("prints no address and no whole id", async () => {
		await run("--start", "--write");
		await run();
		await run("--reset", "ada@example.com", "--reason", "Lost", "--write");
		expect(lines.join("\n")).not.toContain("ada@");
		expect(lines.join("\n")).not.toContain("user-000001");
	});

	it("explains itself for an option it does not know", async () => {
		expect(await run("--enable")).toBe(1);
		expect(lines[0]).toContain("--reset");
	});
});
