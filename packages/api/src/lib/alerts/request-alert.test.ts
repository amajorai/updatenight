import { beforeEach, describe, expect, it, mock } from "bun:test";
import type { AlertMessage } from "./messages.ts";

// The answer to a tool request reaches the member who sent it.

const sent = mock(async (_userId: string, _alert: AlertMessage) => undefined);
let on = true;

mock.module("./config.ts", () => ({
	alertsOn: () => on,
	availableAlertTypes: () => ["request"],
}));
mock.module("./deliver.ts", () => ({ deliverAlert: sent }));

const { alertRequest } = await import("./request-alert.ts");

const APPROVED = {
	deciderId: "admin",
	entry: { kind: "mcp", slug: "ledger" },
	name: "Ledger MCP",
	requestId: "r1",
	userId: "ada",
};

beforeEach(() => {
	on = true;
	sent.mockClear();
});

describe("the alert about a tool request", () => {
	it("opens the new page after an approval", async () => {
		await alertRequest(APPROVED);
		expect(sent.mock.calls).toEqual([
			[
				"ada",
				{
					body: "Your request was approved. See its page and get the badge.",
					path: "/mcp/ledger",
					tag: "request-r1",
					title: "Ledger MCP is in the directory",
					type: "request",
				},
			],
		]);
	});

	it("says why a tool was not added, and opens the list of requests", async () => {
		await alertRequest({
			...APPROVED,
			entry: null,
			reason: "The link does not open.",
		});
		expect(sent.mock.calls[0]?.[1]).toMatchObject({
			body: "The link does not open.",
			path: "/account/requests",
			title: "Ledger MCP was not added",
		});
	});

	it("stays away without a requester, for an admin's own, and while off", async () => {
		await alertRequest({ ...APPROVED, userId: undefined });
		await alertRequest({ ...APPROVED, userId: "admin" });
		on = false;
		await alertRequest(APPROVED);
		expect(sent).not.toHaveBeenCalled();
	});
});
