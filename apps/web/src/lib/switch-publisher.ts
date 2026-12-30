import { answered } from "./reach";

/**
 * Why the change of the active publisher failed, in words for the person, or
 * null when it worked.
 */
export async function switchProblem(
	change: Promise<{ error: { message?: string } | null }>
): Promise<string | null> {
	const { error } = await answered(change);
	return error ? error.message || "Try again in a moment." : null;
}
