// The apps that may start a device sign-in (POST /api/auth/device/code), by
// the client id each one sends, with the name the approval page shows. The
// ids are public (apps/cli/src/auth.ts, apps/extension/lib/auth.ts,
// apps/mcp/src/auth.rs), so the list narrows who can start a sign-in; the
// approval page still has to show who is asking. An app that signs in this
// way and is missing here cannot sign in at all: device-clients.test.ts reads
// the id of each app from its source and fails when one is not listed.
const DEVICE_CLIENT_NAMES: ReadonlyMap<string, string> = new Map([
	["updatenight-cli", "Update Night CLI"],
	["updatenight-extension", "Update Night browser extension"],
	["updatenight-mcp", "Update Night MCP server"],
]);

/** True only for a client id of the list above. */
export function isDeviceClient(clientId: unknown): boolean {
	return typeof clientId === "string" && DEVICE_CLIENT_NAMES.has(clientId);
}

/** The name of a known device client, or undefined for any other id. */
export function deviceClientName(clientId: unknown): string | undefined {
	return typeof clientId === "string"
		? DEVICE_CLIENT_NAMES.get(clientId)
		: undefined;
}
