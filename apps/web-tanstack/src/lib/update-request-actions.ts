import { createServerFn } from "@tanstack/react-start";

export const submitUpdateRequest = createServerFn({ method: "POST" })
	.inputValidator(
		(data: { entryId: string; reasons: string[]; comment: string }) => data,
	)
	.handler(async ({ data }) => {
		try {
			const { connectMongo, UpdateRequest } = await import("@updatenight/db");
			await connectMongo();
			await UpdateRequest.create({
				entryId: data.entryId,
				reasons: data.reasons,
				comment: data.comment.trim() || undefined,
			});
			return { ok: true };
		} catch (err) {
			return {
				ok: false,
				error: err instanceof Error ? err.message : "Failed to submit request",
			};
		}
	});
