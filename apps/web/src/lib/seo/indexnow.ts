const KEY_PATTERN = /^[A-Za-z0-9-]{8,128}$/;

/**
 * The IndexNow key the web host proves ownership with, at
 * /indexnow-key.txt. Same rule as the API's pingIndexNow: only while
 * INDEXNOW_ENABLED=true and INDEXNOW_KEY is 8 to 128 letters, digits or
 * dashes; otherwise null and the route answers 404.
 */
export function indexNowKeyFile(
	env: Record<string, string | undefined>
): string | null {
	if (env.INDEXNOW_ENABLED !== "true") {
		return null;
	}
	const key = env.INDEXNOW_KEY?.trim();
	return key && KEY_PATTERN.test(key) ? key : null;
}
