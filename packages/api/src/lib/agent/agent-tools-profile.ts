import { z } from "zod";
import {
	currentDisplayName,
	displayNameSchema,
	replaceDisplayName,
} from "../profile-name.ts";
import { AgentToolRefusal, writeTool } from "./agent-tools.ts";

/**
 * The one account tool of the agent: the display name. It always waits for
 * the member's approval. The email, the password, linked sign-ins, sessions,
 * API keys, billing and account deletion have no tool at all; the agent
 * points the member to the account page for them.
 */

// The name before may be longer than a new one may be: accounts from a
// social sign-in bring theirs along.
const renameSchema = z.strictObject({
	before: z.string().min(1).max(500),
	after: displayNameSchema,
});

export const changeDisplayNameTool = writeTool({
	name: "changeDisplayName",
	kind: "account",
	description:
		"Change the display name of the signed-in member's account. The member always approves it first.",
	inputSchema: z.strictObject({
		name: z.string().min(1).max(100).describe("The new display name."),
	}),
	argsSchema: renameSchema,
	undoSchema: renameSchema,
	async prepare(userId, input) {
		const after = displayNameSchema.parse(input.name.trim());
		const before = await currentDisplayName(userId);
		if (before === null) {
			throw new AgentToolRefusal("I could not find your account.");
		}
		if (before.length > 500) {
			throw new AgentToolRefusal(
				"Your current name is too long for me to keep for an undo. Change it on /account."
			);
		}
		if (before === after) {
			throw new AgentToolRefusal(`Your name is already ${after}.`);
		}
		return {
			args: { before, after },
			changes: [{ label: "Display name", before, after }],
			title: "Change your display name",
			undo: true,
		};
	},
	async apply(userId, args) {
		if (!(await replaceDisplayName(userId, args.before, args.after))) {
			throw new AgentToolRefusal(
				"Your name changed since I asked, so I left it alone."
			);
		}
		return {
			entity: { kind: "user", id: userId },
			sentence: `Changed your display name to ${args.after}`,
			summary: `Your display name is now ${args.after}.`,
			undo: args,
		};
	},
	async undo(userId, payload) {
		if (!(await replaceDisplayName(userId, payload.after, payload.before))) {
			throw new AgentToolRefusal(
				"Your name changed since, so I left it as it is."
			);
		}
		return `Your display name is ${payload.before} again.`;
	},
});
