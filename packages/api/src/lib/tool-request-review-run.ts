import { connectedDb } from "./connected-db.ts";
import { fetchPreview } from "./preview.ts";
import { submitPublicTool } from "./public-writes.ts";
import { directoryCandidates } from "./tool-request-dedupe.ts";
import {
	dailyCap,
	pageText,
	REVIEW_TIMEOUT_MS,
	type ReviewDeps,
	type ReviewOutcome,
	type ReviewTarget,
	reviewAnswer,
	runToolRequestReview,
} from "./tool-request-review.ts";

// The AI check wired to the database, the bounded page fetcher and the
// server's own model setup (AI_BACKEND, AI_MODEL, CLAUDE_TRIAGE_MODEL).

async function modelReady(): Promise<boolean> {
	const ai = await import("@updatenight/ai");
	try {
		const backend = ai.resolveAiBackend();
		return backend.kind === "opencode" || ai.claudeLoginAvailable();
	} catch {
		return false;
	}
}

export function reviewDeps(): ReviewDeps {
	return {
		available: modelReady,
		cap: dailyCap(),
		now: () => new Date(),
		log: (message) => console.error(message),
		candidates: directoryCandidates,
		page: async (url) => pageText(await fetchPreview(url)),
		async ask(prompt, system) {
			const ai = await import("@updatenight/ai");
			const { object } = await ai.queryObject(
				prompt,
				system,
				reviewAnswer,
				REVIEW_TIMEOUT_MS,
				{ model: ai.CLAUDE_TRIAGE_MODEL_ID }
			);
			return { answer: object, model: ai.aiModelId(ai.CLAUDE_TRIAGE_MODEL_ID) };
		},
		async attemptsSince(since) {
			const { ToolRequest } = await connectedDb();
			return await ToolRequest.countDocuments({
				"aiReview.attemptedAt": { $gte: since },
			});
		},
		async load(id) {
			const { ToolRequest } = await connectedDb();
			return (await ToolRequest.findById(id)
				.select("url name kind note ogTitle ogDescription status draftSource")
				.lean()) as ReviewTarget | null;
		},
		async save(id, update) {
			const { ToolRequest } = await connectedDb();
			// A request an admin decided meanwhile keeps its decision, and an
			// admin's own draft is never replaced.
			await ToolRequest.updateOne(
				{ _id: id, status: "pending" },
				{
					$set: {
						aiReview: update.aiReview,
						...(update.match ? { match: update.match } : {}),
					},
				}
			);
			if (update.draft) {
				await ToolRequest.updateOne(
					{ _id: id, status: "pending", draftSource: { $ne: "admin" } },
					{ $set: { draft: update.draft, draftSource: "ai" } }
				);
			}
		},
	};
}

/** Runs the AI check of a new request in the background. */
export function scheduleReview(id: string): void {
	reviewNow(id).catch((error: unknown) => {
		console.error(
			`[tool-request] AI check of ${id} stopped: ${error instanceof Error ? error.message : String(error)}`
		);
	});
}

/** Stores a request (see submitPublicTool), then starts its AI check. */
export async function submitAndReview(
	...args: Parameters<typeof submitPublicTool>
) {
	const created = (await submitPublicTool(...args)) as { _id?: unknown } | null;
	if (created?._id != null) {
		scheduleReview(String(created._id));
	}
	return created;
}

export function reviewNow(id: string): Promise<ReviewOutcome> {
	return runToolRequestReview(id, reviewDeps());
}
