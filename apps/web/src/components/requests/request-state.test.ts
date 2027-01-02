import { describe, expect, test } from "bun:test";
import type { OwnToolRequest } from "@updatenight/types/tool-request";
import { newAnswerIds, requestName } from "./request-state";

const request = (more: Partial<OwnToolRequest> = {}): OwnToolRequest => ({
	_id: "r1",
	createdAt: "2026-12-30T10:00:00.000Z",
	status: "pending",
	url: "https://www.ledger.example.com/mcp",
	...more,
});

describe("the name of a request", () => {
	test("is that of its page, then what the sender wrote, then the link", () => {
		const entry = {
			entryId: "e1",
			kind: "mcp",
			name: "Ledger",
			slug: "ledger",
		};
		const all = { entry, name: "My ledger", ogTitle: "Ledger | Home" };
		expect(requestName(request(all))).toBe("Ledger");
		expect(requestName(request({ ...all, entry: null }))).toBe("My ledger");
		expect(requestName(request({ ogTitle: "Ledger | Home" }))).toBe(
			"Ledger | Home"
		);
		expect(requestName(request())).toBe("ledger.example.com");
	});
});

describe("new answers", () => {
	test("are the decided requests that were not seen", () => {
		const seen = "2026-12-31T10:00:00.000Z";
		expect(
			newAnswerIds([
				request({ _id: "waiting" }),
				request({ _id: "old", status: "reviewed" }),
				request({ _id: "yes", status: "approved" }),
				request({ _id: "no", status: "rejected" }),
				request({ _id: "read", decisionSeenAt: seen, status: "approved" }),
			])
		).toEqual(["yes", "no"]);
	});
});
