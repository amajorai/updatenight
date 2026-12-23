import { beforeEach, describe, expect, it } from "bun:test";
import {
	type ConfirmInput,
	confirmTwoStep,
	hashRecoveryCode,
	makeRecoveryCodes,
} from "./confirm.ts";
import {
	type MemoryTwoStep,
	memoryTwoStep,
	viewer,
} from "./memory-store.fixtures.ts";

const NOW = new Date("2026-12-22T12:00:00Z");
const PAUSE = 15 * 60_000;
const RECOVERY_CODE = /^[0-9a-f]{5}-[0-9a-f]{5}$/;

let memory: MemoryTwoStep;
beforeEach(() => {
	memory = memoryTwoStep();
});

const answer = (right: boolean, over: Partial<ConfirmInput> = {}, now = NOW) =>
	confirmTwoStep(
		memory.store,
		viewer(),
		{ method: "app", verify: async () => right, ...over },
		now
	);

describe("confirming a second step", () => {
	it("remembers a right answer for the session and writes it down", async () => {
		expect(await answer(true, { action: "POST /admin/users" })).toEqual({
			ok: true,
		});
		expect(memory.proofs.get("session-1")).toMatchObject({
			confirmedAt: NOW,
			pass: { action: "POST /admin/users" },
			userId: "admin-1",
		});
		expect(memory.audits.map((line) => line.action)).toEqual([
			"two_step.confirmed",
		]);
	});

	it("remembers nothing for a wrong one", async () => {
		expect(await answer(false)).toMatchObject({ ok: false });
		expect(memory.proofs.size).toBe(0);
		expect(memory.audits.map((line) => line.action)).toEqual([
			"two_step.check_failed",
		]);
	});

	it("pauses for 15 minutes after five wrong codes, for a right one too", async () => {
		for (let tries = 0; tries < 5; tries += 1) {
			expect(await answer(false)).not.toHaveProperty("pausedUntil");
		}
		const pausedUntil = new Date(NOW.getTime() + PAUSE);
		expect(await answer(true)).toMatchObject({ ok: false, pausedUntil });
		expect(await answer(true, {}, pausedUntil)).toEqual({ ok: true });
	});

	it("does not pause a passkey, which nobody can guess", async () => {
		for (let tries = 0; tries < 6; tries += 1) {
			await answer(false);
		}
		expect(await answer(true)).toHaveProperty("pausedUntil");
		expect(await answer(true, { method: "passkey" })).toEqual({ ok: true });
	});

	it("starts the count over after a right answer", async () => {
		for (let round = 0; round < 3; round += 1) {
			for (let tries = 0; tries < 4; tries += 1) {
				await answer(false);
			}
			expect(await answer(true)).toEqual({ ok: true });
		}
	});

	it("takes a code of the app only once", async () => {
		expect(await answer(true, { code: "123456" })).toEqual({ ok: true });
		expect(await answer(true, { code: "123456" })).toMatchObject({ ok: false });
	});
});

describe("recovery codes of an account with passkeys only", () => {
	it("are ten different codes, stored as hashes, each good for one use", async () => {
		const codes = await makeRecoveryCodes(memory.store, "admin-1");
		expect(new Set(codes).size).toBe(10);
		for (const code of codes) {
			expect(code).toMatch(RECOVERY_CODE);
			expect(memory.recoveryCodes.get("admin-1")).not.toContain(code);
		}
		// Typed with a space and capitals it is the same code.
		const typed = (codes[0] ?? "").toUpperCase().replace("-", " ");
		const hash = hashRecoveryCode("admin-1", typed);
		expect(await memory.store.spendRecoveryCode("admin-1", hash)).toBe(true);
		expect(await memory.store.spendRecoveryCode("admin-1", hash)).toBe(false);
		expect(await memory.store.countRecoveryCodes("admin-1")).toBe(9);
	});
});
