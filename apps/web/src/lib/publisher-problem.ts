/** Why the settings of a publisher cannot be shown. */
export type PublisherProblem = "failed" | "missing" | "not-on-team";

/**
 * Reads the error of better-auth's get-full-organization call. It answers 400
 * for a publisher that does not exist and 403 to somebody outside its team;
 * anything else is a failure that can pass.
 */
export function publisherProblem(
	error: { status?: number } | null | undefined
): PublisherProblem {
	if (error?.status === 400 || error?.status === 404) {
		return "missing";
	}
	return error?.status === 403 ? "not-on-team" : "failed";
}
