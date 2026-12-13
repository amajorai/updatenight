/**
 * The send gate of deal invites: both switches, set exactly, and an approval
 * of this build's template version. Moved out of send-path.test.ts.
 */
import { describe, expect, it } from "bun:test";
import { CLOSED_SEND_GATE, gateAllows, readSendGate } from "./send-gate.ts";
import { TEMPLATE_VERSION } from "./template.ts";

const OPEN_ENV = {
	DEALS_EMAIL_ENABLED: "true",
	DEALS_EMAIL_TEMPLATE_APPROVED: TEMPLATE_VERSION,
};
const OPEN_GATE = readSendGate(OPEN_ENV);

describe("send gate", () => {
	it("is closed unless both switches are set exactly", () => {
		const closed: Record<string, string | undefined>[] = [
			{},
			{ DEALS_EMAIL_ENABLED: "true" },
			{ DEALS_EMAIL_TEMPLATE_APPROVED: TEMPLATE_VERSION },
			{ ...OPEN_ENV, DEALS_EMAIL_ENABLED: undefined },
			{ ...OPEN_ENV, DEALS_EMAIL_ENABLED: "" },
			{ ...OPEN_ENV, DEALS_EMAIL_ENABLED: "false" },
			{ ...OPEN_ENV, DEALS_EMAIL_ENABLED: "1" },
			{ ...OPEN_ENV, DEALS_EMAIL_ENABLED: "yes" },
			{ ...OPEN_ENV, DEALS_EMAIL_ENABLED: "TRUE" },
			{ ...OPEN_ENV, DEALS_EMAIL_ENABLED: " true" },
			{ ...OPEN_ENV, DEALS_EMAIL_TEMPLATE_APPROVED: "" },
			{ ...OPEN_ENV, DEALS_EMAIL_TEMPLATE_APPROVED: "true" },
			{
				...OPEN_ENV,
				DEALS_EMAIL_TEMPLATE_APPROVED: "deal-invite-2026-11-29.1",
			},
			{
				...OPEN_ENV,
				DEALS_EMAIL_TEMPLATE_APPROVED: `${TEMPLATE_VERSION} `,
			},
			{
				...OPEN_ENV,
				DEALS_EMAIL_TEMPLATE_APPROVED: TEMPLATE_VERSION.toUpperCase(),
			},
		];
		for (const env of closed) {
			const gate = readSendGate(env);
			expect(gate.open).toBe(false);
			expect(gate.approvedVersion).toBeNull();
			expect(gate.closedBy.length).toBeGreaterThan(0);
			expect(gateAllows(gate, TEMPLATE_VERSION)).toBe(false);
		}
	});

	it("opens only for the template version of this build", () => {
		expect(OPEN_GATE).toEqual({
			open: true,
			approvedVersion: TEMPLATE_VERSION,
			closedBy: [],
		});
		expect(gateAllows(OPEN_GATE, TEMPLATE_VERSION)).toBe(true);
		// An approval of the old wording does not carry over to a new one.
		expect(gateAllows(OPEN_GATE, "deal-invite-2027-01-01.1")).toBe(false);
		expect(gateAllows(OPEN_GATE, "")).toBe(false);
		const next = readSendGate(OPEN_ENV, "deal-invite-2027-01-01.1");
		expect(next.open).toBe(false);
	});

	it("names what is missing and never a value", () => {
		const gate = readSendGate({ DEALS_EMAIL_TEMPLATE_APPROVED: "something" });
		expect(gate.closedBy).toHaveLength(2);
		expect(gate.closedBy.join(" ")).toContain("DEALS_EMAIL_ENABLED");
		expect(gate.closedBy.join(" ")).not.toContain("something");
	});

	it("treats a missing gate, and one that was tampered with, as closed", () => {
		expect(gateAllows(undefined, TEMPLATE_VERSION)).toBe(false);
		expect(gateAllows(CLOSED_SEND_GATE, TEMPLATE_VERSION)).toBe(false);
		expect(
			gateAllows(
				{ open: true, approvedVersion: TEMPLATE_VERSION, closedBy: ["x"] },
				TEMPLATE_VERSION
			)
		).toBe(false);
		expect(
			gateAllows(
				{ open: true, approvedVersion: null, closedBy: [] },
				TEMPLATE_VERSION
			)
		).toBe(false);
	});
});
