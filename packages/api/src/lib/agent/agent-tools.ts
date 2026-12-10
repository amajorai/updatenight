import type {
	AgentActionKind,
	AgentChange,
	AgentWriteToolName,
} from "@updatenight/types/agent";
import { type z, ZodError } from "zod";
import {
	agentChangesSchema,
	MAX_CHANGE_TEXT,
	MAX_SUMMARY,
	MAX_TITLE,
} from "./agent-contract.ts";

/**
 * The frame of a write tool of the agent. A tool never writes when the model
 * calls it: `prepare` reads what the change would do and returns the approve
 * card plus the arguments to store, `apply` makes the change once the member
 * approved, and `undo` reverses it from the activity log. Every step gets the
 * signed-in user's id from the server and checks ownership itself; nothing
 * the model or the browser sends names the account.
 */

/**
 * A refusal a member should read: the change is not possible (not theirs,
 * gone, changed since, over a budget). Nothing was written. `retry` marks a
 * refusal that may pass later, such as a write budget.
 */
export class AgentToolRefusal extends Error {
	readonly retry: boolean;
	constructor(message: string, retry = false) {
		super(message);
		this.name = "AgentToolRefusal";
		this.retry = retry;
	}
}

export interface AgentEntity {
	id: string;
	kind: string;
}

export interface Proposal<Args> {
	args: Args;
	changes: AgentChange[];
	title: string;
	/** True when the change can be undone from the activity log. */
	undo: boolean;
}

export interface Applied<Undo> {
	entity: AgentEntity;
	/** The activity log row, in the past tense. */
	sentence: string;
	/** What the member reads on the card and the model is told. */
	summary: string;
	/** What `undo` needs, or null when this change cannot be undone. */
	undo: Undo | null;
}

export interface WriteToolSpec<Input, Args, Undo> {
	apply(userId: string, args: Args): Promise<Applied<Undo>>;
	argsSchema: z.ZodType<Args>;
	description: string;
	/** The input the model sees. Plain JSON shapes only, no transforms. */
	inputSchema: z.ZodType<Input>;
	kind: AgentActionKind;
	name: AgentWriteToolName;
	prepare(userId: string, input: Input): Promise<Proposal<Args>>;
	undo(userId: string, payload: Undo): Promise<string>;
	undoSchema: z.ZodType<Undo>;
}

/** A write tool with its types erased; every boundary is parsed. */
export interface AgentWriteTool {
	apply(userId: string, args: unknown): Promise<Applied<unknown>>;
	description: string;
	inputSchema: z.ZodType;
	kind: AgentActionKind;
	name: AgentWriteToolName;
	prepare(userId: string, input: unknown): Promise<Proposal<unknown>>;
	undo(userId: string, payload: unknown): Promise<string>;
}

export type AgentWriteTools = Readonly<
	Record<AgentWriteToolName, AgentWriteTool>
>;

/** A text cut to `max` characters for a card, a sentence or a summary. */
export function clip(text: string, max: number): string {
	const characters = Array.from(text);
	return characters.length <= max
		? text
		: `${characters.slice(0, max - 3).join("")}...`;
}

function invalidInput(error: unknown): never {
	if (error instanceof ZodError) {
		const issue = error.issues[0];
		const where = issue?.path.length ? ` (${issue.path.join(".")})` : "";
		throw new AgentToolRefusal(
			`That request does not fit${where}: ${issue?.message ?? "invalid input"}`
		);
	}
	throw error;
}

/**
 * Wraps a tool spec so the input of the model, the stored arguments and the
 * stored undo payload are each parsed at the boundary, and the card and the
 * texts stay inside the stored bounds.
 */
export function writeTool<Input, Args, Undo>(
	spec: WriteToolSpec<Input, Args, Undo>
): AgentWriteTool {
	return {
		name: spec.name,
		kind: spec.kind,
		description: spec.description,
		inputSchema: spec.inputSchema,
		async prepare(userId, input) {
			// The rules of the change itself (a post schema, a name schema)
			// refuse in the same words as a bad input.
			const proposal = await Promise.resolve()
				.then(() => spec.prepare(userId, spec.inputSchema.parse(input)))
				.catch(invalidInput);
			return {
				args: spec.argsSchema.parse(proposal.args),
				changes: agentChangesSchema.parse(
					proposal.changes.map((change) => ({
						label: change.label,
						after: clip(change.after, MAX_CHANGE_TEXT),
						...(change.before === undefined
							? {}
							: { before: clip(change.before, MAX_CHANGE_TEXT) }),
					}))
				),
				title: clip(proposal.title, MAX_TITLE),
				undo: proposal.undo,
			};
		},
		async apply(userId, args) {
			const applied = await spec.apply(userId, spec.argsSchema.parse(args));
			return {
				entity: applied.entity,
				sentence: clip(applied.sentence, MAX_SUMMARY),
				summary: clip(applied.summary, MAX_SUMMARY),
				undo:
					applied.undo === null ? null : spec.undoSchema.parse(applied.undo),
			};
		},
		async undo(userId, payload) {
			return clip(
				await spec.undo(userId, spec.undoSchema.parse(payload)),
				MAX_SUMMARY
			);
		},
	};
}
