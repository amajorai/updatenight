import { auth } from "@updatenight/auth";
import { auditTwoStep } from "@updatenight/auth/two-step/confirm";
import {
	staffRefusal,
	type TwoStepAction,
	type TwoStepViewer,
} from "@updatenight/auth/two-step/gate";
import { mongoTwoStepStore } from "@updatenight/auth/two-step/store";
import {
	TWO_STEP_SETUP,
	type TwoStepRefusal,
} from "@updatenight/config/two-step";
import { adminActionOf } from "./admin-actions.ts";

export const twoStepStore = mongoTwoStepStore(
	async () => (await auth.$context).adapter
);

/** The account and session of a request, from what getSession answered. */
export function viewerOf(session: unknown): TwoStepViewer | null {
	const found = session as {
		session?: {
			createdAt?: Date | string;
			id?: string;
			impersonatedBy?: unknown;
			viaDevice?: unknown;
		};
		user?: { id?: string; role?: unknown; twoFactorEnabled?: unknown };
	} | null;
	if (!(found?.session?.id && found.user?.id)) {
		return null;
	}
	return {
		id: found.user.id,
		role: found.user.role,
		session: {
			createdAt: found.session.createdAt ?? null,
			id: found.session.id,
			indirect: Boolean(
				found.session.viaDevice || found.session.impersonatedBy
			),
		},
		twoFactorEnabled: found.user.twoFactorEnabled,
	};
}

/**
 * The two-step rule for one request of an admin or staff account. An allowed
 * critical action leaves an audit line.
 */
export async function checkStaff(
	viewer: TwoStepViewer,
	action: TwoStepAction
): Promise<TwoStepRefusal | null> {
	const refusal = await staffRefusal(twoStepStore, viewer, action);
	if (!refusal && action.level !== "routine") {
		await auditTwoStep(twoStepStore, {
			action: "admin.critical_action",
			actorId: viewer.id,
			meta: { request: action.key },
		});
	}
	return refusal;
}

/** The rule for a request that a staff guard has already let through. */
export async function checkStaffRequest(
	session: unknown,
	request: Request,
	path: string
): Promise<TwoStepRefusal | null> {
	const viewer = viewerOf(session);
	if (!viewer) {
		return {
			code: TWO_STEP_SETUP,
			error: "Sign in again to open the admin pages",
		};
	}
	return checkStaff(viewer, await adminActionOf(request, path));
}
