import type { ContentfulStatusCode } from "hono/utils/http-status";

/** Why the auth library refused a call, in its own words. */
export interface AuthRefusal {
	error: string;
	status: ContentfulStatusCode;
}

/**
 * The refusal in an error of the auth library ("You cannot ban yourself"),
 * or null for a fault, which stays an error of the server.
 */
export function authRefusal(error: unknown): AuthRefusal | null {
	if (!(error instanceof Error && error.name === "APIError")) {
		return null;
	}
	const { statusCode } = error as Error & { statusCode?: unknown };
	if (
		typeof statusCode !== "number" ||
		statusCode < 400 ||
		statusCode >= 500 ||
		!error.message
	) {
		return null;
	}
	return { error: error.message, status: statusCode as ContentfulStatusCode };
}
