import "./stand-in.ts";
import { assert, choice, test } from "@anomaly/tear/mbt";
import { MAX_WRONG_CODES } from "@updatenight/config/two-step";
import { type MemoryDb, memoryHost } from "./memory-db.ts";

/**
 * The second step of a signed-in session, on the store of the running server:
 * app codes, recovery codes, the pause after wrong codes and the pass that is
 * good for one action.
 */
const { mongoTwoStepStore } = await import("../../auth/src/two-step/store.ts");
const { confirmTwoStep, hashRecoveryCode } = await import(
	"../../auth/src/two-step/confirm.ts"
);

const USER = "ada";
const NOW = new Date("2026-01-05T12:00:00Z");
const ACTION = "POST /admin/role";
const APP_CODE = "123456";
const RECOVERY_CODE = "ab12c-3de4f";
const SESSIONS = ["laptop", "phone"];

type Act =
	| { code: string; method: "app" | "recovery"; op: "confirm"; session: string }
	| { op: "use"; session: string };

interface Snap {
	failures: number;
	locked: boolean;
	recoveryCodes: number;
}

const auth = {
	count: async () => 0,
	deleteMany: async () => 0,
	update: async () => null,
};

const twoStep = memoryHost<Act, Snap>({
	act: async (action, bug) => {
		const real = mongoTwoStepStore(async () => auth);
		const store =
			bug === "code-used-twice" ? { ...real, passTry: async () => true } : real;
		if (action.op === "use") {
			return { passed: await store.spendPass(action.session, ACTION, NOW) };
		}
		const { code, method, session } = action;
		let asked = false;
		const answer = await confirmTwoStep(
			store,
			{ id: USER, session: { id: session } },
			{
				action: ACTION,
				...(method === "app" && { code }),
				method,
				verify: () => {
					asked = true;
					return method === "app"
						? Promise.resolve(code === APP_CODE)
						: store.spendRecoveryCode(USER, hashRecoveryCode(USER, code));
				},
			},
			NOW
		);
		return { asked, ok: answer.ok };
	},
	observe: (db: MemoryDb) => {
		const row = db.rows("TwoStepAccount")[0];
		return {
			failures: Number(row?.failures ?? 0),
			locked: Boolean(row?.lockedUntil),
			recoveryCodes: ((row?.recoveryCodes as unknown[]) ?? []).length,
		};
	},
	seed: (db) => {
		db.rows("TwoStepAccount").push({
			_id: USER,
			failures: 0,
			lockedUntil: null,
			recoveryCodes: [hashRecoveryCode(USER, RECOVERY_CODE)],
			usedCodes: [],
		});
	},
});

interface State {
	/** Answers that were right, per code. */
	right: Record<string, number>;
	spent: number;
	/** Wrong codes that were checked, until the first right one. */
	wrong: number;
}

const total = (state: State) =>
	Object.values(state.right).reduce((all, one) => all + one, 0);

export default test<Act, State, { twoStep: typeof twoStep }>({
	act: (w, action) => {
		w.hosts.twoStep.send(action);
	},
	bug: "code-used-twice",
	check: (w) => {
		for (const code of [APP_CODE, RECOVERY_CODE]) {
			assert((w.state.right[code] ?? 0) <= 1, "a code works once");
		}
		assert(w.state.spent <= total(w.state), "a pass is good for one action");
		assert(
			total(w.state) > 0 || w.state.wrong <= MAX_WRONG_CODES,
			"no code is checked during the pause"
		);
	},
	choices: () => {
		const confirm = (method: "app" | "recovery", code: string, weight = 1) =>
			SESSIONS.map((session) =>
				choice<Act>({ code, method, op: "confirm", session }, weight)
			);
		return [
			...confirm("app", APP_CODE),
			...confirm("app", "000000", 3),
			...confirm("recovery", RECOVERY_CODE),
			...SESSIONS.map((session) => choice<Act>({ op: "use", session })),
		];
	},
	concurrency: 2,
	hosts: { twoStep },
	id: "two-step",
	maxSteps: 8,
	reply: (w, sent, reply) => {
		const { action } = sent;
		if (action.op === "use") {
			w.state.spent += (reply as { passed: boolean }).passed ? 1 : 0;
			return;
		}
		const { asked, ok } = reply as { asked: boolean; ok: boolean };
		if (ok) {
			w.state.right[action.code] = (w.state.right[action.code] ?? 0) + 1;
		} else if (asked && total(w.state) === 0) {
			w.state.wrong += 1;
		}
	},
	state: () => ({ right: {}, spent: 0, wrong: 0 }),
});
