/**
 * The two switches of the send path. Nothing is handed to a provider that
 * delivers unless BOTH hold:
 * - DEALS_EMAIL_ENABLED is exactly "true" (unset, empty, "1", "yes" and
 *   "TRUE" all mean off);
 * - DEALS_EMAIL_TEMPLATE_APPROVED is exactly the version of the template
 *   this build renders, so a change of the wording closes the gate again
 *   until the owner approves the new version.
 *
 * While the gate is closed the run only renders and writes dry-run files.
 * The gate is read where the run starts and again by the provider right
 * before each send.
 */
import { TEMPLATE_VERSION } from "./template.ts";

export const DEALS_EMAIL_ENABLED_ENV = "DEALS_EMAIL_ENABLED";
export const DEALS_EMAIL_TEMPLATE_APPROVED_ENV =
	"DEALS_EMAIL_TEMPLATE_APPROVED";

export interface SendGate {
	/** The template version the owner approved, when the gate is open. */
	approvedVersion: string | null;
	/** Why the gate is closed; empty when it is open. */
	closedBy: string[];
	open: boolean;
}

/** A gate that lets nothing through: the default of every run. */
export const CLOSED_SEND_GATE: SendGate = {
	open: false,
	approvedVersion: null,
	closedBy: ["no send gate was given"],
};

export function readSendGate(
	env: Record<string, string | undefined>,
	templateVersion: string = TEMPLATE_VERSION
): SendGate {
	const closedBy: string[] = [];
	if (env[DEALS_EMAIL_ENABLED_ENV] !== "true") {
		closedBy.push(`${DEALS_EMAIL_ENABLED_ENV} is not "true"`);
	}
	const approved = env[DEALS_EMAIL_TEMPLATE_APPROVED_ENV];
	if (!approved) {
		closedBy.push(`${DEALS_EMAIL_TEMPLATE_APPROVED_ENV} is not set`);
	} else if (!templateVersion || approved !== templateVersion) {
		closedBy.push(
			`${DEALS_EMAIL_TEMPLATE_APPROVED_ENV} does not name the template of this build (${templateVersion})`
		);
	}
	const open = closedBy.length === 0;
	return {
		open,
		approvedVersion: open ? templateVersion : null,
		closedBy,
	};
}

/** True only for an open gate that approved exactly this template version. */
export function gateAllows(
	gate: SendGate | undefined,
	templateVersion: string
): boolean {
	return (
		gate?.open === true &&
		gate.closedBy.length === 0 &&
		Boolean(templateVersion) &&
		gate.approvedVersion === templateVersion
	);
}
