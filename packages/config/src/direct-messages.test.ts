import { describe, expect, it } from "bun:test";
import { directMessagesEnabled } from "./direct-messages.ts";

describe("the switch of direct messages", () => {
	it("is off unless the value is true", () => {
		for (const value of [undefined, "", "1", "yes", "false"]) {
			expect(directMessagesEnabled({ DIRECT_MESSAGES_ENABLED: value })).toBe(
				false
			);
		}
		expect(directMessagesEnabled({ DIRECT_MESSAGES_ENABLED: " True " })).toBe(
			true
		);
	});
});
