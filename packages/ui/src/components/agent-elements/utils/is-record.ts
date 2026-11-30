/** True for any non null object (arrays included): a value whose fields can be read. */
export function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}
