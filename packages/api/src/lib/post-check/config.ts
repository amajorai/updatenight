import { OPENCODE_DEFAULT_MODEL } from "@updatenight/ai/ai-backend";

/**
 * The automatic check of new posts and its settings. Off unless
 * POST_CHECK_ENABLED is exactly "true" and OPENCODE_API_KEY is set: then no
 * post leaves the server.
 */
export const POST_CHECK_ENV = "POST_CHECK_ENABLED";
export const POST_CHECK_MODEL_ENV = "POST_CHECK_MODEL";

export type EnvSource = Record<string, string | undefined>;

export interface PostCheckConfig {
	apiKey: string;
	baseUrl?: string;
	kind: "opencode";
	model: string;
}

/** The settings of the check, or null while it is off. */
export function postCheckConfig(
	source: EnvSource = process.env
): PostCheckConfig | null {
	const apiKey = source.OPENCODE_API_KEY?.trim();
	if (source[POST_CHECK_ENV]?.trim() !== "true" || !apiKey) {
		return null;
	}
	const baseUrl = source.OPENCODE_BASE_URL?.trim();
	return {
		apiKey,
		kind: "opencode",
		model: source[POST_CHECK_MODEL_ENV]?.trim() || OPENCODE_DEFAULT_MODEL,
		...(baseUrl ? { baseUrl } : {}),
	};
}
