import { zValidator } from "@hono/zod-validator";
import {
	auditTwoStep,
	confirmTwoStep,
} from "@updatenight/auth/two-step/confirm";
import {
	ownAccountRefusal,
	RECOVERY_CODES_ACTION,
	readStanding,
	type TwoStepViewer,
	twoStepStatus,
} from "@updatenight/auth/two-step/gate";
import { User } from "@updatenight/db/models/auth.model";
import { type Context, Hono } from "hono";
import { z } from "zod";
import { twoStepStore, viewerOf } from "../lib/two-step.ts";
import {
	checkAppCode,
	checkPasskey,
	checkRecoveryCode,
	hasPassword,
	newRecoveryCodes,
	recoveryCodesLeft,
} from "../lib/two-step-verify.ts";
import {
	requireRoleMiddleware,
	requireUserMiddleware,
} from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";

const twoStep = new Hono<AppEnv>();
twoStep.use("*", requireUserMiddleware());
twoStep.use("*", async (c, next) => {
	c.header("Cache-Control", "private, no-store");
	await next();
});

/** The viewer of a request the user guard has let through. */
function viewerOfRequest(c: Context<AppEnv>): TwoStepViewer {
	const viewer = viewerOf(c.get("session"));
	if (!viewer) {
		throw new Error("A signed-in request has no session id");
	}
	return viewer;
}

twoStep.get("/", async (c) => {
	const viewer = viewerOfRequest(c);
	const [needsPassword, codesLeft] = await Promise.all([
		hasPassword(viewer.id),
		recoveryCodesLeft(
			twoStepStore,
			viewer.id,
			viewer.twoFactorEnabled === true
		),
	]);
	return c.json(
		await twoStepStatus(twoStepStore, viewer, {
			needsPassword,
			recoveryCodesLeft: codesLeft,
		})
	);
});

const confirmInput = z.object({
	// The action a refusal named, for a role change or another action that
	// asks every time.
	action: z
		.string()
		.max(200)
		.regex(/^[A-Z]+ \/\S+$/)
		.optional(),
	code: z.string().trim().min(6).max(40).optional(),
	method: z.enum(["app", "passkey", "recovery"]),
	// The answer of the browser to the passkey question.
	response: z.record(z.string(), z.unknown()).optional(),
});

twoStep.post("/confirm", zValidator("json", confirmInput), async (c) => {
	const { action, code, method, response } = c.req.valid("json");
	const viewer = viewerOfRequest(c);
	const { app, passkeys } = await readStanding(
		twoStepStore,
		viewer,
		new Date()
	);
	const offered = method === "passkey" ? passkeys > 0 : app || passkeys > 0;
	if (!offered || (method === "app" && !app)) {
		return c.json({ error: "This account does not use that method" }, 400);
	}
	if (method === "passkey" ? !response : !code) {
		return c.json({ error: "Type the code or use your passkey" }, 400);
	}
	const { headers } = c.req.raw;
	const verify = () => {
		if (method === "passkey") {
			return checkPasskey(headers, viewer.id, response);
		}
		return method === "app"
			? checkAppCode(headers, code as string)
			: checkRecoveryCode(twoStepStore, {
					app,
					code: code as string,
					headers,
					userId: viewer.id,
				});
	};
	const result = await confirmTwoStep(twoStepStore, viewer, {
		action,
		code: method === "app" ? code : undefined,
		method,
		verify,
	});
	if (result.ok) {
		return c.json({ ok: true });
	}
	return c.json({ error: result.error }, result.pausedUntil ? 429 : 400);
});

twoStep.post(
	"/recovery-codes",
	zValidator("json", z.object({ password: z.string().max(200).optional() })),
	async (c) => {
		const viewer = viewerOfRequest(c);
		const { app, passkeys } = await readStanding(
			twoStepStore,
			viewer,
			new Date()
		);
		if (!(app || passkeys > 0)) {
			return c.json(
				{ error: "Set up an authenticator app or a passkey first" },
				400
			);
		}
		const refusal = await ownAccountRefusal(twoStepStore, viewer, {
			key: RECOVERY_CODES_ACTION,
			level: "always",
		});
		if (refusal) {
			return c.json(refusal, 403);
		}
		const codes = await newRecoveryCodes(twoStepStore, {
			app,
			headers: c.req.raw.headers,
			password: c.req.valid("json").password,
			userId: viewer.id,
		});
		if (!codes) {
			return c.json({ error: "That password is not right" }, 400);
		}
		await auditTwoStep(twoStepStore, {
			action: "two_step.recovery_codes_made",
			actorId: viewer.id,
			targetId: viewer.id,
		});
		return c.json({ codes });
	}
);

// The way back in for somebody who lost every method and every recovery
// code: another admin removes them, says why, and the account sets up new
// ones at its next sign-in.
const adminTwoStep = new Hono<AppEnv>();
adminTwoStep.use("*", requireRoleMiddleware("admin"));

const ACCOUNT_ID = /^[0-9a-f]{24}$/i;

adminTwoStep.post(
	"/:id/reset",
	zValidator("json", z.object({ reason: z.string().trim().min(3).max(500) })),
	async (c) => {
		const id = c.req.param("id").toLowerCase();
		const actorId = c.get("user")?.id ?? "";
		if (id === actorId) {
			return c.json(
				{ error: "You cannot reset your own. Use a recovery code" },
				400
			);
		}
		if (!(ACCOUNT_ID.test(id) && (await User.exists({ _id: id })))) {
			return c.json({ error: "Account not found" }, 404);
		}
		await auditTwoStep(twoStepStore, {
			action: "two_step.reset",
			actorId,
			meta: { reason: c.req.valid("json").reason },
			targetId: id,
		});
		await twoStepStore.reset(id);
		return c.json({ ok: true });
	}
);

export { adminTwoStep, twoStep };
