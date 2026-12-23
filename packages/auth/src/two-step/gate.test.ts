import { beforeEach, describe, expect, it } from "bun:test";
import {
	TWO_STEP_CONFIRM,
	TWO_STEP_SETUP,
	TWO_STEP_SIGN_IN_AGAIN,
} from "@updatenight/config/two-step";
import { saveSessionProof } from "./confirm.ts";
import {
	ownAccountRefusal,
	staffRefusal,
	type TwoStepAction,
	twoStepStatus,
} from "./gate.ts";
import {
	type MemoryTwoStep,
	memoryTwoStep,
	viewer,
} from "./memory-store.fixtures.ts";

const NOW = new Date("2026-12-22T12:00:00Z");
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const at = (ms: number) => new Date(NOW.getTime() + ms);

const READ: TwoStepAction = { key: "GET /admin/users", level: "routine" };
const SEND: TwoStepAction = { key: "POST /admin/send", level: "critical" };
const ROLE: TwoStepAction = {
	key: "PATCH /admin/users/u2/role",
	level: "always",
};
const ROLE_OF_OTHER: TwoStepAction = {
	key: "PATCH /admin/users/u3/role",
	level: "always",
};

let memory: MemoryTwoStep;
beforeEach(() => {
	memory = memoryTwoStep();
	memory.policy = { enforceAt: at(3 * DAY), noticeUserIds: ["admin-1"] };
});

const withApp = viewer({ twoFactorEnabled: true });
const ask = (action: TwoStepAction, who = withApp, now = NOW) =>
	staffRefusal(memory.store, who, action, now);
const confirm = (action?: string, now = NOW) =>
	saveSessionProof(
		memory.store,
		{ id: "session-1", userId: "admin-1" },
		action,
		now
	);

describe("before the rule is started", () => {
	it("asks nothing of anybody", async () => {
		memory.policy = null;
		for (const action of [READ, SEND, ROLE]) {
			expect(await ask(action)).toBeNull();
			expect(await ask(action, viewer())).toBeNull();
		}
	});
});

describe("an admin without a method", () => {
	it("may work while it is spared, and not after that", async () => {
		expect(await ask(READ, viewer())).toBeNull();
		expect(await ask(READ, viewer(), at(3 * DAY))).toMatchObject({
			code: TWO_STEP_SETUP,
		});
	});

	it("is not spared when the account became staff later", async () => {
		for (const role of ["admin", "editor"]) {
			expect(await ask(READ, viewer({ id: "new", role }))).toMatchObject({
				code: TWO_STEP_SETUP,
			});
		}
	});
});

describe("an admin with a method", () => {
	it("must confirm on a session that never did, while spared too", async () => {
		expect(await ask(READ)).toEqual({
			code: TWO_STEP_CONFIRM,
			error: expect.any(String),
			methods: ["app", "recovery"],
		});
		memory.passkeys.set("admin-1", 1);
		expect((await ask(READ))?.methods).toEqual(["passkey", "app", "recovery"]);
	});

	it("may read for 7 days, and is asked again 30 minutes later for a critical action", async () => {
		await confirm();
		expect(await ask(SEND, withApp, at(29 * MINUTE))).toBeNull();
		expect(await ask(SEND, withApp, at(30 * MINUTE))).toMatchObject({
			code: TWO_STEP_CONFIRM,
		});
		expect(await ask(READ, withApp, at(6 * DAY))).toBeNull();
		expect(await ask(READ, withApp, at(7 * DAY))).toMatchObject({
			code: TWO_STEP_CONFIRM,
		});
	});

	it("is confirmed on its own session only", async () => {
		await confirm();
		const other = viewer({
			session: { id: "session-2" },
			twoFactorEnabled: true,
		});
		expect(await ask(READ, other)).toMatchObject({ code: TWO_STEP_CONFIRM });
	});

	it("is asked every time for a role change, and for that change only", async () => {
		await confirm();
		expect(await ask(ROLE)).toMatchObject({
			action: ROLE.key,
			code: TWO_STEP_CONFIRM,
		});
		await confirm(ROLE.key);
		expect(await ask(ROLE_OF_OTHER)).not.toBeNull();
		expect(await ask(ROLE)).toBeNull();
		expect(await ask(ROLE)).not.toBeNull();
	});

	it("opens the second request of a change, for 15 minutes and once", async () => {
		const start: TwoStepAction = {
			key: "GET /start",
			level: "always",
			unlocks: "POST /finish",
		};
		const finish: TwoStepAction = { key: "POST /finish", level: "always" };
		await confirm(start.key);
		expect(await ask(finish)).not.toBeNull();
		expect(await ask(start)).toBeNull();
		expect(await ask(start)).not.toBeNull();
		expect(await ask(finish, withApp, at(14 * MINUTE))).toBeNull();
		expect(await ask(finish, withApp, at(14 * MINUTE))).not.toBeNull();

		await confirm(start.key);
		expect(await ask(start)).toBeNull();
		expect(await ask(finish, withApp, at(15 * MINUTE))).not.toBeNull();
	});

	it("has 5 minutes to use the answer for a role change", async () => {
		await confirm(ROLE.key);
		expect(await ask(ROLE, withApp, at(5 * MINUTE))).not.toBeNull();
	});
});

describe("changes to the own sign-in", () => {
	const add: TwoStepAction = { key: "POST /add", level: "critical" };
	const own = (who = viewer({ role: "user" }), action = add) =>
		ownAccountRefusal(memory.store, who, action, NOW);

	it("need a sign-in of the last 30 minutes for the first method", async () => {
		expect(await own()).toMatchObject({ code: TWO_STEP_SIGN_IN_AGAIN });
		const session = { createdAt: at(-29 * MINUTE), id: "session-1" };
		const user = viewer({ role: "user", session });
		expect(await own(user)).toBeNull();
		expect(await own(user, ROLE)).toBeNull();
	});

	it("ask for the sign-in too when the change asks every time", async () => {
		expect(await own(viewer({ role: "user" }), ROLE)).toMatchObject({
			code: TWO_STEP_SIGN_IN_AGAIN,
		});
	});

	it("do not take a new session that no sign-in made", async () => {
		const session = { createdAt: NOW, id: "session-1", indirect: true };
		expect(await own(viewer({ role: "user", session }))).toMatchObject({
			code: TWO_STEP_SIGN_IN_AGAIN,
		});
	});

	it("need the second step of an account that has one, whatever its role", async () => {
		const user = viewer({
			role: "user",
			session: { createdAt: NOW, id: "session-1" },
			twoFactorEnabled: true,
		});
		expect(await own(user)).toMatchObject({ code: TWO_STEP_CONFIRM });
		await confirm();
		expect(await own(user)).toBeNull();
		expect(await own(user, ROLE)).not.toBeNull();
	});
});

describe("the status", () => {
	const status = (who = viewer(), now = NOW) =>
		twoStepStatus(
			memory.store,
			who,
			{ needsPassword: false, recoveryCodesLeft: 0 },
			now
		);

	it("says what the admin pages have to show", async () => {
		expect(await status()).toMatchObject({ staff: true, state: "ok" });
		expect((await status(viewer(), at(3 * DAY))).state).toBe("setup");
		expect((await status(withApp)).state).toBe("confirm");
		await confirm();
		expect((await status(withApp)).state).toBe("ok");
	});

	it("tells nobody else about the rule", async () => {
		expect(await status(viewer({ role: "user" }))).toMatchObject({
			staff: false,
			state: "ok",
		});
	});
});
