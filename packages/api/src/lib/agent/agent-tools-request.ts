import { TOOL_REQUEST_KINDS } from "@updatenight/types/tool-request";
import { z } from "zod";
import {
	PublicWriteLimitError,
	submitPublicTool,
	toolRequestInput,
} from "../public-writes.ts";
import { checkDuplicate } from "../tool-request-dedupe.ts";
import { scheduleReview } from "../tool-request-review-run.ts";
import { AgentToolRefusal, writeTool } from "./agent-tools.ts";

/**
 * Asks for a tool that the directory does not have, the same request as the
 * "Request a tool" form: the member approves it, then it waits for a person
 * who reviews it. The agent never adds an entry itself.
 */

const requestSchema = z.strictObject({
	kind: z.enum(TOOL_REQUEST_KINDS).optional(),
	name: z.string().trim().min(1).max(80),
	url: toolRequestInput.shape.url,
});

type ToolAsk = z.infer<typeof requestSchema>;

async function refuseRepeat(userId: string, ask: ToolAsk): Promise<void> {
	const repeat = await checkDuplicate(ask, userId);
	if (repeat.kind === "listed") {
		throw new AgentToolRefusal(
			`${repeat.entry.name} is already in the directory, with the slug ${repeat.entry.slug}.`
		);
	}
	if (repeat.kind === "requested" && repeat.own) {
		throw new AgentToolRefusal(
			`You already asked for ${ask.name}. It is waiting for review.`
		);
	}
	if (repeat.kind !== "new") {
		throw new AgentToolRefusal(`${ask.name} is already waiting for review.`);
	}
}

export const requestToolTool = writeTool({
	name: "requestTool",
	kind: "create",
	description:
		"Ask Update Night to add a tool, skill or MCP server that is not in the directory, by its name and its own web address or repository. The member approves the request, then a person reviews it. Use only an address that searchWeb, readLink or the member gave you.",
	inputSchema: z.strictObject({
		kind: z
			.enum(TOOL_REQUEST_KINDS)
			.optional()
			.describe("What it is. Leave out when unsure."),
		name: z.string().min(1).max(80).describe("The name of the tool."),
		url: z
			.string()
			.url()
			.max(2048)
			.describe("Its own website or its repository."),
	}),
	argsSchema: requestSchema,
	undoSchema: z.never(),
	async prepare(userId, input) {
		const args = requestSchema.parse(input);
		await refuseRepeat(userId, args);
		return {
			args,
			changes: [
				{ label: "Name", after: args.name },
				{ label: "Link", after: args.url },
			],
			title: `Ask to add ${args.name}`,
			undo: false,
		};
	},
	async apply(userId, args) {
		// Someone may have asked for it while the card was open.
		await refuseRepeat(userId, args);
		let created: { _id?: unknown } | null;
		try {
			created = await submitPublicTool(args, userId);
		} catch (error) {
			if (error instanceof PublicWriteLimitError) {
				throw new AgentToolRefusal(error.message, true);
			}
			throw error;
		}
		const id = String(created?._id ?? "");
		if (id) {
			scheduleReview(id);
		}
		return {
			entity: { kind: "tool-request", id },
			sentence: `Asked to add ${args.name}`,
			summary: `Asked for ${args.name}. It is on the site once a person has reviewed it.`,
			undo: null,
		};
	},
	undo() {
		return Promise.reject(
			new AgentToolRefusal("A request for a tool cannot be undone here.")
		);
	},
});
