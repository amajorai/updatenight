import { describe, expect, it } from "bun:test";
import { pendingInvitations } from "./pending-invitations";

const NOW = Date.parse("2026-12-30T12:00:00Z");

describe("the pending invitations of a publisher", () => {
	it("marks the ones that have run out", () => {
		const open = { expiresAt: "2026-12-31T12:00:00Z", status: "pending" };
		const old = { expiresAt: new Date(NOW - 1000), status: "pending" };
		expect(pendingInvitations([open, old], NOW)).toEqual([
			{ invitation: open, ranOut: false },
			{ invitation: old, ranOut: true },
		]);
	});

	it("leaves out the ones that were answered or taken back", () => {
		const expiresAt = "2026-12-31T12:00:00Z";
		expect(
			pendingInvitations(
				[
					{ expiresAt, status: "accepted" },
					{ expiresAt, status: "canceled" },
				],
				NOW
			)
		).toEqual([]);
	});
});
