import { afterEach, describe, expect, test } from "bun:test";
import {
	confirmed,
	currentAsk,
	guardActions,
	NOT_CONFIRMED,
	subscribeAsk,
} from "./confirm.ts";
import { digestOf, refusalText } from "./refusal.ts";

const QUIET = { code: "TWO_STEP_CONFIRM", methods: ["app", "recovery"] };
const ROLE = { ...QUIET, action: "PATCH /admin/users/1/role" };

const asked: (string | undefined)[] = [];
let stop: (() => void) | undefined;

/** A dialog that gives the same answer to every question. */
function answer(yes: boolean) {
	stop = subscribeAsk(() => {
		const ask = currentAsk();
		if (ask) {
			asked.push(ask.refusal.action);
			queueMicrotask(() => ask.settle(yes));
		}
	});
}

afterEach(() => {
	stop?.();
	asked.length = 0;
});

/** An action the API refuses `times` times, then lets through. */
function action(body: object, times: number, throws = false) {
	let calls = 0;
	return {
		calls: () => calls,
		run: async () => {
			calls += 1;
			await Promise.resolve();
			if (calls > times) {
				return { ok: true };
			}
			if (throws) {
				throw Object.assign(new Error("hidden"), { digest: digestOf(body) });
			}
			return { error: refusalText(body), ok: false };
		},
	};
}

describe("confirmed", () => {
	test("asks nothing when the call goes through or fails by itself", async () => {
		answer(true);
		expect(await confirmed(action(QUIET, 0).run)).toEqual({ ok: true });
		const broken = () => Promise.reject(new Error("The API is down"));
		await expect(confirmed(broken)).rejects.toThrow("The API is down");
		expect(asked).toEqual([]);
	});

	test("runs the call again after a yes, for results and for errors", async () => {
		answer(true);
		for (const throws of [false, true]) {
			const save = action(QUIET, 1, throws);
			expect(await confirmed(save.run)).toEqual({ ok: true });
			expect(save.calls()).toBe(2);
		}
		expect(asked).toHaveLength(2);
	});

	test("says nothing was changed when the dialog is closed", async () => {
		answer(false);
		const save = action(QUIET, 9);
		const result = await confirmed(save.run);
		expect(result).toMatchObject({ error: NOT_CONFIRMED, ok: false });
		expect(save.calls()).toBe(1);
		await expect(confirmed(action(QUIET, 9, true).run)).rejects.toThrow(
			NOT_CONFIRMED
		);
	});

	test("asks once for critical actions that were refused together", async () => {
		answer(true);
		const saves = [action(QUIET, 1), action(QUIET, 1), action(QUIET, 1)];
		await Promise.all(saves.map((save) => confirmed(save.run)));
		expect(asked).toHaveLength(1);
	});

	test("asks for every role change, one after the other", async () => {
		answer(true);
		const saves = [action(ROLE, 1), action(ROLE, 1)];
		await Promise.all(saves.map((save) => confirmed(save.run)));
		expect(asked).toEqual([ROLE.action, ROLE.action]);
	});

	test("gives up when the API keeps asking, and without a dialog", async () => {
		const stuck = action(QUIET, 99);
		expect(await confirmed(stuck.run)).toMatchObject({ ok: false });
		expect(stuck.calls()).toBe(1);
		answer(true);
		expect(await confirmed(stuck.run)).toMatchObject({ ok: false });
		expect(asked).toHaveLength(3);
	});
});

describe("guardActions", () => {
	test("guards every function and keeps the rest", async () => {
		answer(true);
		const save = action(QUIET, 1);
		const api = guardActions({
			href: "/export.csv",
			nested: { save: save.run },
			title: null,
		});
		expect(api.href).toBe("/export.csv");
		expect(api.title).toBeNull();
		expect(await api.nested.save()).toEqual({ ok: true });
		expect(asked).toHaveLength(1);
	});
});
