/**
 * The audit lines of the admin newsletter routes: who did what, and when.
 * A line never holds an address of a reader, only ids and counts.
 */
import type { Context } from "hono";
import { connectedDb } from "../lib/connected-db.ts";
import type { AppEnv } from "../types.ts";

/** The signed-in admin (the admin router guarantees one). */
export function adminOf(c: Context<AppEnv>): { email: string; id: string } {
	const user = c.get("user");
	if (!user) {
		throw new Error("The admin guard did not run");
	}
	return { id: user.id, email: user.email };
}

export async function audit(
	c: Context<AppEnv>,
	action: string,
	targetId: string | undefined,
	meta: Record<string, unknown> = {}
): Promise<void> {
	const { AuditLog } = await connectedDb();
	await AuditLog.create({
		actorId: adminOf(c).id,
		action: `newsletter.${action}`,
		targetId,
		meta,
	});
}

/** An audit line that was written before its work, to be completed after. */
export interface AuditLine {
	/** Sets what became of the work: the final action and its counts. */
	finish(action: string, meta: Record<string, unknown>): Promise<void>;
}

/**
 * Writes the audit line of work that changes many rows before the work
 * starts, so that no such change is ever without a line: when this throws,
 * the caller must not start. `finish` completes the same line afterwards.
 */
export async function openAuditLine(
	c: Context<AppEnv>,
	action: string,
	meta: Record<string, unknown>
): Promise<AuditLine> {
	const { AuditLog } = await connectedDb();
	const line = await AuditLog.create({
		actorId: adminOf(c).id,
		action: `newsletter.${action}`,
		meta,
	});
	return {
		async finish(finalAction, finalMeta) {
			await AuditLog.updateOne(
				{ _id: line._id },
				{ $set: { action: `newsletter.${finalAction}`, meta: finalMeta } }
			);
		},
	};
}
