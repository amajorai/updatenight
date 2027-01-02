import { describe, expect, test } from "bun:test";
import type { PendingAction } from "./pending-action";
import { pendingActionCopy } from "./pending-action-copy";

const ID = "65f0c0ffee00000000000001";
const NOT_PROMISED = /email|undefined|\balert/i;

const ACTIONS: PendingAction[] = [
	{ do: "follow", key: "ada", kind: "person" },
	{ do: "follow", key: "acme", kind: "publisher", name: "Acme" },
	{ do: "follow", key: "ai-agents", kind: "tag" },
	{ do: "like-item", id: ID, type: "entry" },
	{ do: "like-post", id: ID },
	{ do: "message", handle: "ada" },
	{ do: "post" },
	{ do: "react", emoji: "🚀", id: ID },
	{ do: "reply", to: null },
	{ do: "save-entry", id: ID },
	{ do: "save-item", id: ID, type: "post" },
	{ do: "vote", id: ID },
	{ do: "write" },
];

describe("the words for an action", () => {
	test("say what an account gives for what was pressed", () => {
		const offer = (action: PendingAction) => pendingActionCopy(action).offer;
		expect(offer({ do: "save-entry", id: ID })).toBe(
			"Save this tool and find it on every device."
		);
		expect(offer({ do: "save-entry", id: ID, name: "Decepticon" })).toBe(
			"Save Decepticon and find it on every device."
		);
		expect(offer({ do: "save-item", id: ID, type: "news" })).toBe(
			"Save this story and find it on every device."
		);
		expect(offer({ do: "follow", key: "ada", kind: "person" })).toContain(
			"Follow @ada"
		);
		expect(offer({ do: "reply", to: { handle: "ada", id: ID } })).toContain(
			"Reply to @ada"
		);
	});

	test("are there for every action, and promise no email", () => {
		for (const action of ACTIONS) {
			const copy = pendingActionCopy(action);
			expect(copy.offer).toEndWith(".");
			expect(copy.done).not.toBe("");
			expect(copy.failed).not.toBe("");
			expect(Object.values(copy).join(" ")).not.toMatch(NOT_PROMISED);
		}
	});
});
